package bo.gob.aduana.sga.sso.keycloak;

import static org.junit.Assert.assertEquals;
import static org.junit.Assume.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Collections;

import org.junit.Test;

/**
 * Verifica un access token real del realm (no corre por defecto). Ejemplo:
 *
 * <pre>
 * mvn test -Dtest=KeycloakRealTokenTest \
 *   -Dkc.issuer=http://localhost:8888/realms/suma \
 *   -Dkc.jwks=http://localhost:8888/realms/suma/protocol/openid-connect/certs \
 *   -Dkc.component=776f50fa-e5ef-4f4d-b030-de9bd3a19420 \
 *   -Dkc.tokenFile=/ruta/al/access_token -Dkc.expectedTipo=INTERNO
 * </pre>
 */
public class KeycloakRealTokenTest {

    @Test
    public void verificaTokenDelRealm() throws Exception {
        String issuer = System.getProperty("kc.issuer");
        String jwks = System.getProperty("kc.jwks");
        String tokenFile = System.getProperty("kc.tokenFile");
        String component = System.getProperty("kc.component");
        assumeTrue(issuer != null && jwks != null && tokenFile != null && component != null);

        String token = new String(Files.readAllBytes(Paths.get(tokenFile)), StandardCharsets.US_ASCII).trim();
        KeycloakTokenVerifier verifier = new KeycloakTokenVerifier(issuer, "b-sso",
                Collections.singleton("suma-portal-ux"), component, 30,
                new JwksPublicKeyProvider(jwks, jwks.startsWith("http://localhost"), 3000, 3000, 60));

        KeycloakIdentity id = verifier.verifyAuthorizationHeader("Bearer " + token);

        System.out.println("Token real aceptado: nombreUsuario=" + id.getNombreUsuario() + " tipo=" + id.getTipo()
                + " azp=" + id.getClientId());
        String expectedTipo = System.getProperty("kc.expectedTipo");
        if (expectedTipo != null) {
            assertEquals(expectedTipo, id.getTipo());
        }
    }
}
