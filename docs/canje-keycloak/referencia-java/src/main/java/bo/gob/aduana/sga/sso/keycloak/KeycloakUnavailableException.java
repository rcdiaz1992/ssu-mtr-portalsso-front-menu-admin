package bo.gob.aduana.sga.sso.keycloak;

/**
 * No se pudieron obtener las claves públicas del realm (JWKS caído, timeout, respuesta inválida).
 * El canje se rechaza igual (fallo cerrado), pero se informa como servicio no disponible y no como
 * token inválido.
 */
public class KeycloakUnavailableException extends InvalidKeycloakTokenException {

    private static final long serialVersionUID = 1L;

    public KeycloakUnavailableException(String reason, Throwable cause) {
        super(reason, cause);
    }
}
