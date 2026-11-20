package bo.gob.aduana.sga.sso.keycloak;

import java.security.interfaces.RSAPublicKey;

/** Clave pública RS256 del realm con la que se verifica la firma del access token. */
public interface PublicKeyProvider {

    /**
     * @param keyId kid del encabezado del token (puede ser null)
     * @throws InvalidKeycloakTokenException si no hay una clave para ese kid
     * @throws KeycloakUnavailableException si no se pudieron obtener las claves
     */
    RSAPublicKey publicKey(String keyId) throws InvalidKeycloakTokenException;
}
