package bo.gob.aduana.sga.sso.keycloak;

import java.util.Date;

/** Identidad SUMA extraída de un access token de Keycloak ya verificado. */
public final class KeycloakIdentity {

    private final String nombreUsuario;
    private final String tipo;
    private final String subject;
    private final String clientId;
    private final Date expiresAt;

    public KeycloakIdentity(String nombreUsuario, String tipo, String subject, String clientId, Date expiresAt) {
        this.nombreUsuario = nombreUsuario;
        this.tipo = tipo;
        this.subject = subject;
        this.clientId = clientId;
        this.expiresAt = expiresAt == null ? null : new Date(expiresAt.getTime());
    }

    /** Login de SGA_AUTH (claim suma_nombreUsuario), tal como lo devuelve el SSO. */
    public String getNombreUsuario() {
        return nombreUsuario;
    }

    /** INTERNO o EXTERNO (claim suma_tipo). */
    public String getTipo() {
        return tipo;
    }

    /** sub de Keycloak. */
    public String getSubject() {
        return subject;
    }

    /** azp: cliente de Keycloak que obtuvo el token. */
    public String getClientId() {
        return clientId;
    }

    public Date getExpiresAt() {
        return expiresAt == null ? null : new Date(expiresAt.getTime());
    }
}
