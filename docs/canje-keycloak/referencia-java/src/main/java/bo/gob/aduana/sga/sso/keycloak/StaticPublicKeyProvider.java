package bo.gob.aduana.sga.sso.keycloak;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * Clave pública fija del realm: Realm settings → Keys → RS256 → «Public key» (Base64, con o sin
 * encabezados PEM). Para ambientes donde b-sso no alcanza la URL JWKS de Keycloak; al rotar la
 * clave del realm hay que actualizarla.
 */
public final class StaticPublicKeyProvider implements PublicKeyProvider {

    private final RSAPublicKey key;

    public StaticPublicKeyProvider(String base64OrPem) {
        if (base64OrPem == null || base64OrPem.trim().isEmpty()) {
            throw new IllegalArgumentException("Clave pública del realm vacía");
        }
        String body = base64OrPem
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s", "");
        try {
            PublicKey parsed = KeyFactory.getInstance("RSA")
                    .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(body)));
            this.key = (RSAPublicKey) parsed;
        } catch (IllegalArgumentException | GeneralSecurityException e) {
            throw new IllegalArgumentException("Clave pública del realm inválida", e);
        }
    }

    @Override
    public RSAPublicKey publicKey(String keyId) {
        return key;
    }
}
