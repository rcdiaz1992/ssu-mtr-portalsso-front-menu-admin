package bo.gob.aduana.sga.sso.keycloak;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.MalformedURLException;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Claves RS256 del realm desde {@code {issuer}/protocol/openid-connect/certs}.
 *
 * Cachea por kid y solo vuelve a pedir el JWKS ante un kid desconocido (rotación de claves), como
 * máximo una vez cada {@code minRefreshSeconds}, para que tokens con kid inventado no generen tráfico
 * hacia Keycloak. Usa el trust store de la JVM: no hay modo «confiar en todo».
 */
public final class JwksPublicKeyProvider implements PublicKeyProvider {

    private static final int MAX_JWKS_BYTES = 64 * 1024;

    private final URL jwksUrl;
    private final int connectTimeoutMs;
    private final int readTimeoutMs;
    private final long minRefreshMillis;
    private final ObjectMapper mapper = new ObjectMapper();

    private volatile Map<String, RSAPublicKey> keys = Collections.emptyMap();
    private long lastFetchMillis;
    private boolean fetchedOnce;
    private boolean lastFetchFailed;

    /**
     * @param allowHttp solo para desarrollo; en producción el JWKS debe ser HTTPS
     */
    public JwksPublicKeyProvider(String jwksUrl, boolean allowHttp, int connectTimeoutMs, int readTimeoutMs,
            long minRefreshSeconds) {
        try {
            this.jwksUrl = new URL(jwksUrl);
        } catch (MalformedURLException e) {
            throw new IllegalArgumentException("URL JWKS inválida", e);
        }
        String protocol = this.jwksUrl.getProtocol();
        if (!"https".equals(protocol) && !(allowHttp && "http".equals(protocol))) {
            throw new IllegalArgumentException("La URL JWKS debe ser HTTPS");
        }
        if (connectTimeoutMs <= 0 || readTimeoutMs <= 0) {
            throw new IllegalArgumentException("Los timeouts del JWKS deben ser mayores a 0");
        }
        this.connectTimeoutMs = connectTimeoutMs;
        this.readTimeoutMs = readTimeoutMs;
        this.minRefreshMillis = Math.max(0, minRefreshSeconds) * 1000L;
    }

    @Override
    public RSAPublicKey publicKey(String keyId) throws InvalidKeycloakTokenException {
        if (keyId == null || keyId.isEmpty()) {
            throw new InvalidKeycloakTokenException("token sin kid");
        }
        RSAPublicKey key = keys.get(keyId);
        if (key != null) {
            return key;
        }
        synchronized (this) {
            key = keys.get(keyId);
            if (key != null) {
                return key;
            }
            long now = System.currentTimeMillis();
            if (fetchedOnce && now - lastFetchMillis < minRefreshMillis) {
                if (lastFetchFailed) {
                    throw new KeycloakUnavailableException("JWKS no disponible (reintento pendiente)", null);
                }
                throw new InvalidKeycloakTokenException("kid desconocido");
            }
            lastFetchMillis = now;
            fetchedOnce = true;
            try {
                keys = fetch();
                lastFetchFailed = false;
            } catch (KeycloakUnavailableException e) {
                lastFetchFailed = true;
                throw e;
            }
        }
        key = keys.get(keyId);
        if (key == null) {
            throw new InvalidKeycloakTokenException("kid desconocido");
        }
        return key;
    }

    private Map<String, RSAPublicKey> fetch() throws KeycloakUnavailableException {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) jwksUrl.openConnection();
            conn.setConnectTimeout(connectTimeoutMs);
            conn.setReadTimeout(readTimeoutMs);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Accept", "application/json");
            int status = conn.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new KeycloakUnavailableException("JWKS respondió HTTP " + status, null);
            }
            try (InputStream in = conn.getInputStream()) {
                return parse(mapper.readTree(readBounded(in)));
            }
        } catch (IOException e) {
            throw new KeycloakUnavailableException("No se pudo obtener el JWKS: " + e.getClass().getSimpleName(), e);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static byte[] readBounded(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) != -1) {
            if (out.size() + n > MAX_JWKS_BYTES) {
                throw new IOException("JWKS demasiado grande");
            }
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    /** Solo claves RSA de firma; Keycloak publica además la clave RSA-OAEP de cifrado (use=enc). */
    static Map<String, RSAPublicKey> parse(JsonNode jwks) throws KeycloakUnavailableException {
        JsonNode list = jwks == null ? null : jwks.get("keys");
        if (list == null || !list.isArray()) {
            throw new KeycloakUnavailableException("JWKS sin lista de claves", null);
        }
        Map<String, RSAPublicKey> result = new HashMap<>();
        for (JsonNode jwk : list) {
            String kid = jwk.path("kid").asText("");
            String use = jwk.path("use").asText("sig");
            String alg = jwk.path("alg").asText("RS256");
            if (kid.isEmpty() || !"RSA".equals(jwk.path("kty").asText()) || !"sig".equals(use)
                    || !"RS256".equals(alg)) {
                continue;
            }
            try {
                Base64.Decoder b64 = Base64.getUrlDecoder();
                BigInteger modulus = new BigInteger(1, b64.decode(jwk.path("n").asText()));
                BigInteger exponent = new BigInteger(1, b64.decode(jwk.path("e").asText()));
                result.put(kid, (RSAPublicKey) KeyFactory.getInstance("RSA")
                        .generatePublic(new RSAPublicKeySpec(modulus, exponent)));
            } catch (IllegalArgumentException | GeneralSecurityException e) {
                // Clave mal formada: se ignora y, si el token la usa, se rechaza por kid desconocido.
            }
        }
        return Collections.unmodifiableMap(result);
    }
}
