package bo.gob.aduana.sga.sso.keycloak;

import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.InvalidClaimException;
import com.auth0.jwt.exceptions.JWTDecodeException;
import com.auth0.jwt.exceptions.JWTVerificationException;
import com.auth0.jwt.exceptions.SignatureVerificationException;
import com.auth0.jwt.exceptions.TokenExpiredException;
import com.auth0.jwt.interfaces.DecodedJWT;

/**
 * Verifica el access token que el portal obtuvo de Keycloak (usuario/contraseña SUMA + código por
 * correo) antes de abrir la sesión SUMA en su nombre.
 *
 * Exige: firma RS256 con la clave del realm, iss exacto, aud que incluya la audiencia de b-sso,
 * exp vigente (con margen), typ=Bearer (no se aceptan ID tokens), azp dentro de la lista de clientes
 * permitidos, sub de un usuario del proveedor sso-suma (f:{componente}:…) y los claims
 * suma_nombreUsuario / suma_tipo que ese proveedor publica.
 *
 * El control del sub impide que un usuario local de Keycloak con el atributo suma_nombreUsuario
 * cargado a mano abra la sesión SUMA de otra persona.
 */
public final class KeycloakTokenVerifier {

    public static final String CLAIM_NOMBRE_USUARIO = "suma_nombreUsuario";
    public static final String CLAIM_TIPO = "suma_tipo";

    private static final int MAX_TOKEN_LENGTH = 16 * 1024;
    private static final int MAX_NOMBRE_USUARIO = 100;
    private static final long MAX_LEEWAY_SECONDS = 120;
    private static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");
    private static final Set<String> TIPOS = Collections.unmodifiableSet(
            new LinkedHashSet<String>(Arrays.asList("INTERNO", "EXTERNO")));

    private final String issuer;
    private final String audience;
    private final Set<String> allowedClients;
    private final String subjectPrefix;
    private final long leewaySeconds;
    private final PublicKeyProvider keys;

    /**
     * @param issuer                iss exacto del realm, p. ej. https://sso.aduana.gob.bo/realms/suma
     * @param audience              audiencia que debe traer el token (mapper del cliente), p. ej. b-sso
     * @param allowedClients        clientes (azp) autorizados a canjear, p. ej. suma-portal-ux
     * @param federationComponentId id del componente sso-suma del realm (User federation)
     * @param leewaySeconds         tolerancia de reloj para exp/iat/nbf (0..120)
     */
    public KeycloakTokenVerifier(String issuer, String audience, Set<String> allowedClients,
            String federationComponentId, long leewaySeconds, PublicKeyProvider keys) {
        if (isBlank(issuer) || isBlank(audience)) {
            throw new IllegalArgumentException("issuer y audience son obligatorios");
        }
        if (isBlank(federationComponentId) || federationComponentId.contains(":")) {
            throw new IllegalArgumentException("Falta el id del componente sso-suma");
        }
        if (allowedClients == null || allowedClients.isEmpty()) {
            throw new IllegalArgumentException("Debe haber al menos un cliente permitido");
        }
        if (leewaySeconds < 0 || leewaySeconds > MAX_LEEWAY_SECONDS) {
            throw new IllegalArgumentException("leewaySeconds fuera de rango (0.." + MAX_LEEWAY_SECONDS + ")");
        }
        if (keys == null) {
            throw new IllegalArgumentException("Falta el proveedor de claves");
        }
        this.issuer = issuer;
        this.audience = audience;
        this.allowedClients = Collections.unmodifiableSet(new LinkedHashSet<String>(allowedClients));
        this.subjectPrefix = "f:" + federationComponentId.trim() + ":";
        this.leewaySeconds = leewaySeconds;
        this.keys = keys;
    }

    /** Valor del encabezado Authorization: {@code Bearer <access token>}. */
    public KeycloakIdentity verifyAuthorizationHeader(String authorization) throws InvalidKeycloakTokenException {
        if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new InvalidKeycloakTokenException("falta Authorization: Bearer");
        }
        return verify(authorization.substring(7).trim());
    }

    public KeycloakIdentity verify(String token) throws InvalidKeycloakTokenException {
        if (isBlank(token) || token.length() > MAX_TOKEN_LENGTH) {
            throw new InvalidKeycloakTokenException("token ausente o demasiado largo");
        }
        DecodedJWT unverified;
        try {
            unverified = JWT.decode(token);
        } catch (JWTDecodeException e) {
            throw new InvalidKeycloakTokenException("token mal formado");
        }
        if (!"RS256".equals(unverified.getAlgorithm())) {
            throw new InvalidKeycloakTokenException("algoritmo no permitido: " + shorten(unverified.getAlgorithm()));
        }
        RSAPublicKey key = keys.publicKey(unverified.getKeyId());

        DecodedJWT jwt;
        try {
            jwt = JWT.require(Algorithm.RSA256(key, null))
                    .withIssuer(issuer)
                    .withAudience(audience)
                    .acceptLeeway(leewaySeconds)
                    .build()
                    .verify(token);
        } catch (TokenExpiredException e) {
            throw new InvalidKeycloakTokenException("token expirado");
        } catch (SignatureVerificationException e) {
            throw new InvalidKeycloakTokenException("firma inválida");
        } catch (InvalidClaimException e) {
            throw new InvalidKeycloakTokenException("claim inválido: " + shorten(e.getMessage()));
        } catch (JWTVerificationException e) {
            throw new InvalidKeycloakTokenException("token rechazado: " + e.getClass().getSimpleName());
        }

        if (jwt.getExpiresAt() == null) {
            throw new InvalidKeycloakTokenException("token sin exp");
        }
        String typ = jwt.getClaim("typ").asString();
        if (!"Bearer".equals(typ)) {
            throw new InvalidKeycloakTokenException("no es un access token (typ=" + shorten(typ) + ")");
        }
        String azp = jwt.getClaim("azp").asString();
        if (azp == null || !allowedClients.contains(azp)) {
            throw new InvalidKeycloakTokenException("cliente no permitido: " + shorten(azp));
        }
        String subject = jwt.getSubject();
        if (subject == null || !subject.startsWith(subjectPrefix) || subject.length() == subjectPrefix.length()) {
            throw new InvalidKeycloakTokenException("el usuario no pertenece al proveedor sso-suma");
        }
        String nombreUsuario = jwt.getClaim(CLAIM_NOMBRE_USUARIO).asString();
        if (isBlank(nombreUsuario) || nombreUsuario.length() > MAX_NOMBRE_USUARIO
                || !nombreUsuario.equals(nombreUsuario.trim()) || CONTROL.matcher(nombreUsuario).find()) {
            throw new InvalidKeycloakTokenException("claim " + CLAIM_NOMBRE_USUARIO + " ausente o inválido");
        }
        String tipo = jwt.getClaim(CLAIM_TIPO).asString();
        if (tipo == null || !TIPOS.contains(tipo)) {
            throw new InvalidKeycloakTokenException("claim " + CLAIM_TIPO + " ausente o inválido");
        }
        return new KeycloakIdentity(nombreUsuario, tipo, subject, azp, jwt.getExpiresAt());
    }

    private static boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private static String shorten(String value) {
        if (value == null) {
            return "null";
        }
        String clean = CONTROL.matcher(value).replaceAll("?");
        return clean.length() > 60 ? clean.substring(0, 60) + "…" : clean;
    }
}
