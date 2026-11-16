package bo.gob.aduana.sga.sso.keycloak;

import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.Base64;
import java.util.Date;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTCreator;
import com.auth0.jwt.algorithms.Algorithm;

/** Claves y tokens de prueba con la forma de un access token de Keycloak 26 (realm suma). */
final class TestKeys {

    static final String ISSUER = "https://sso.example.test/realms/suma";
    static final String AUDIENCE = "b-sso";
    static final String CLIENT = "suma-portal-ux";
    static final String COMPONENT = "776f50fa-e5ef-4f4d-b030-de9bd3a19420";

    final String kid;
    final RSAPublicKey publicKey;
    final RSAPrivateKey privateKey;

    TestKeys(String kid) {
        this.kid = kid;
        try {
            KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
            gen.initialize(2048);
            KeyPair pair = gen.generateKeyPair();
            this.publicKey = (RSAPublicKey) pair.getPublic();
            this.privateKey = (RSAPrivateKey) pair.getPrivate();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Access token válido; cada prueba cambia lo que necesita. */
    JWTCreator.Builder accessToken() {
        long now = System.currentTimeMillis();
        return JWT.create()
                .withKeyId(kid)
                .withIssuer(ISSUER)
                .withAudience(AUDIENCE, "account")
                .withSubject("f:" + COMPONENT + ":INTERNO:jyampassi")
                .withIssuedAt(new Date(now))
                .withExpiresAt(new Date(now + 300_000))
                .withClaim("typ", "Bearer")
                .withClaim("azp", CLIENT)
                .withClaim("preferred_username", "jyampassi")
                .withClaim(KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO, "jyampassi@aduana.gob.bo")
                .withClaim(KeycloakTokenVerifier.CLAIM_TIPO, "INTERNO");
    }

    String sign(JWTCreator.Builder builder) {
        return builder.sign(Algorithm.RSA256(publicKey, privateKey));
    }

    String publicKeyBase64() {
        return Base64.getEncoder().encodeToString(publicKey.getEncoded());
    }

    /** Entrada JWKS como la publica Keycloak en /protocol/openid-connect/certs. */
    String jwk(String use, String alg) {
        return "{\"kid\":\"" + kid + "\",\"kty\":\"RSA\",\"alg\":\"" + alg + "\",\"use\":\"" + use + "\","
                + "\"n\":\"" + b64url(publicKey.getModulus()) + "\",\"e\":\"" + b64url(publicKey.getPublicExponent())
                + "\"}";
    }

    private static String b64url(BigInteger value) {
        byte[] bytes = value.toByteArray();
        if (bytes.length > 1 && bytes[0] == 0) {
            bytes = Arrays.copyOfRange(bytes, 1, bytes.length);
        }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
