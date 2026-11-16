package bo.gob.aduana.sga.sso.keycloak;

/**
 * El access token no se acepta. El mensaje describe el motivo para el log del servidor;
 * nunca incluye el token y no debe devolverse al cliente.
 */
public class InvalidKeycloakTokenException extends Exception {

    private static final long serialVersionUID = 1L;

    public InvalidKeycloakTokenException(String reason) {
        super(reason);
    }

    public InvalidKeycloakTokenException(String reason, Throwable cause) {
        super(reason, cause);
    }
}
