package bo.gob.aduana.sga.sso.keycloak;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

import javax.annotation.PostConstruct;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.PropertySource;
import org.springframework.core.env.Environment;

/**
 * Configuración del canje Keycloak → sesión SUMA (b-sso, Spring 4.3).
 *
 * Archivo fuera del WAR, junto a secretKey.txt; ver keycloak-canje.properties.example.
 * Sin archivo, con enabled=false o con configuración incompleta el canje queda deshabilitado
 * (el endpoint responde 503) y el login clásico no se ve afectado.
 */
@Configuration
@PropertySource(value = "file:${sso.keycloak.canje.config:/u02/jboss/data/auth/config/keycloak-canje.properties}",
        ignoreResourceNotFound = true)
public class KeycloakCanjeConfiguration {

    private final Logger logger = LoggerFactory.getLogger(KeycloakCanjeConfiguration.class);

    @Autowired
    private Environment env;

    private KeycloakTokenVerifier verifier;
    private Set<String> codigos = Collections.emptySet();

    @PostConstruct
    public void init() {
        if (!Boolean.parseBoolean(env.getProperty("keycloak.canje.enabled", "false"))) {
            logger.info("Canje Keycloak deshabilitado");
            return;
        }
        try {
            String issuer = required("keycloak.canje.issuer");
            String publicKey = env.getProperty("keycloak.canje.public-key", "").trim();
            PublicKeyProvider keys = publicKey.isEmpty()
                    ? new JwksPublicKeyProvider(
                            env.getProperty("keycloak.canje.jwks-url", issuer + "/protocol/openid-connect/certs"),
                            Boolean.parseBoolean(env.getProperty("keycloak.canje.allow-http", "false")),
                            env.getProperty("keycloak.canje.connect-timeout-ms", Integer.class, 3000),
                            env.getProperty("keycloak.canje.read-timeout-ms", Integer.class, 5000),
                            env.getProperty("keycloak.canje.jwks-min-refresh-seconds", Long.class, 60L))
                    : new StaticPublicKeyProvider(publicKey);
            KeycloakTokenVerifier configured = new KeycloakTokenVerifier(issuer,
                    env.getProperty("keycloak.canje.audience", "b-sso"),
                    csv("keycloak.canje.allowed-clients", "suma-portal-ux"),
                    required("keycloak.canje.federation-component-id"),
                    env.getProperty("keycloak.canje.leeway-seconds", Long.class, 30L),
                    keys);
            this.codigos = csv("keycloak.canje.codigos", "portal");
            this.verifier = configured;
            logger.info("Canje Keycloak habilitado: issuer {}, códigos {}", issuer, codigos);
        } catch (RuntimeException e) {
            logger.error("Canje Keycloak deshabilitado por configuración inválida: {}", e.getMessage());
            this.verifier = null;
            this.codigos = Collections.emptySet();
        }
    }

    public boolean isEnabled() {
        return verifier != null;
    }

    public KeycloakTokenVerifier getVerifier() {
        return verifier;
    }

    /** Códigos de módulo (path {codigo}) para los que se permite abrir sesión por canje. */
    public boolean allowsCodigo(String codigo) {
        return codigo != null && codigos.contains(codigo);
    }

    private String required(String key) {
        String value = env.getProperty(key, "").trim();
        if (value.isEmpty()) {
            throw new IllegalStateException("falta " + key);
        }
        return value;
    }

    private Set<String> csv(String key, String defaultValue) {
        Set<String> values = new LinkedHashSet<String>();
        for (String value : env.getProperty(key, defaultValue).split(",")) {
            if (!value.trim().isEmpty()) {
                values.add(value.trim());
            }
        }
        return Collections.unmodifiableSet(values);
    }
}
