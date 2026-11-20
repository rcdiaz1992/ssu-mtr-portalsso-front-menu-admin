package bo.gob.aduana.sga.sso.keycloak;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.util.Collections;
import java.util.Date;

import org.junit.Test;

import com.auth0.jwt.JWTCreator;
import com.auth0.jwt.algorithms.Algorithm;

public class KeycloakTokenVerifierTest {

    private final TestKeys keys = new TestKeys("kid-1");
    private final KeycloakTokenVerifier verifier = new KeycloakTokenVerifier(TestKeys.ISSUER, TestKeys.AUDIENCE,
            Collections.singleton(TestKeys.CLIENT), TestKeys.COMPONENT, 30,
            new StaticPublicKeyProvider(keys.publicKeyBase64()));

    @Test
    public void aceptaAccessTokenValido() throws Exception {
        KeycloakIdentity id = verifier.verifyAuthorizationHeader("Bearer " + keys.sign(keys.accessToken()));

        assertEquals("jyampassi@aduana.gob.bo", id.getNombreUsuario());
        assertEquals("INTERNO", id.getTipo());
        assertEquals(TestKeys.CLIENT, id.getClientId());
        assertEquals("f:" + TestKeys.COMPONENT + ":INTERNO:jyampassi", id.getSubject());
    }

    @Test
    public void rechazaUsuarioLocalDeKeycloakConAtributoCargadoAMano() {
        rejected(keys.accessToken().withSubject("0b6f7c1e-2d3a-4c5b-9e8f-1a2b3c4d5e6f"), "proveedor sso-suma");
    }

    @Test
    public void rechazaUsuarioDeOtroProveedor() {
        rejected(keys.accessToken().withSubject("f:otro-componente:INTERNO:jyampassi"), "proveedor sso-suma");
        rejected(keys.accessToken().withSubject("f:" + TestKeys.COMPONENT + ":"), "proveedor sso-suma");
    }

    @Test
    public void aceptaExpiracionDentroDelMargen() throws Exception {
        long now = System.currentTimeMillis();
        verifier.verify(keys.sign(keys.accessToken()
                .withIssuedAt(new Date(now - 310_000)).withExpiresAt(new Date(now - 10_000))));
    }

    @Test
    public void rechazaTokenExpirado() {
        long now = System.currentTimeMillis();
        rejected(keys.accessToken().withIssuedAt(new Date(now - 600_000)).withExpiresAt(new Date(now - 120_000)),
                "token expirado");
    }

    @Test
    public void rechazaTokenSinExp() {
        String token = keys.sign(com.auth0.jwt.JWT.create()
                .withKeyId(keys.kid).withIssuer(TestKeys.ISSUER).withAudience(TestKeys.AUDIENCE)
                .withClaim("typ", "Bearer").withClaim("azp", TestKeys.CLIENT)
                .withClaim(KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO, "x").withClaim(KeycloakTokenVerifier.CLAIM_TIPO, "INTERNO"));
        rejectedRaw(token, "token sin exp");
    }

    @Test
    public void rechazaOtroEmisor() {
        rejected(keys.accessToken().withIssuer("https://sso.example.test/realms/master"), "claim inválido");
    }

    @Test
    public void rechazaSinAudienciaBsso() {
        rejected(keys.accessToken().withAudience("account"), "claim inválido");
    }

    @Test
    public void rechazaClienteNoPermitido() {
        rejected(keys.accessToken().withClaim("azp", "front-example-sso"), "cliente no permitido");
    }

    @Test
    public void rechazaIdToken() {
        rejected(keys.accessToken().withClaim("typ", "ID"), "no es un access token");
    }

    @Test
    public void rechazaFirmaDeOtraClave() {
        TestKeys other = new TestKeys("kid-1");
        rejectedRaw(other.sign(other.accessToken()), "firma inválida");
    }

    @Test
    public void rechazaHs256ConLaClavePublicaComoSecreto() {
        String token = keys.accessToken().sign(Algorithm.HMAC256(keys.publicKeyBase64()));
        rejectedRaw(token, "algoritmo no permitido");
    }

    @Test
    public void rechazaSinNombreUsuario() {
        rejected(keys.accessToken().withClaim(KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO, " "),
                KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO);
    }

    @Test
    public void rechazaNombreUsuarioConCaracteresDeControl() {
        rejected(keys.accessToken().withClaim(KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO, "jyampassi\nadmin"),
                KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO);
    }

    @Test
    public void rechazaTipoDesconocido() {
        rejected(keys.accessToken().withClaim(KeycloakTokenVerifier.CLAIM_TIPO, "ADMIN"),
                KeycloakTokenVerifier.CLAIM_TIPO);
    }

    @Test
    public void rechazaEncabezadoSinBearer() {
        try {
            verifier.verifyAuthorizationHeader("Basic abc");
            fail("debía rechazarse");
        } catch (InvalidKeycloakTokenException e) {
            assertTrue(e.getMessage().contains("Bearer"));
        }
    }

    @Test
    public void rechazaTokenMalFormadoOMuyLargo() {
        rejectedRaw("no-es-un-jwt", "mal formado");
        StringBuilder big = new StringBuilder();
        while (big.length() <= 16 * 1024) {
            big.append("aaaaaaaaaa");
        }
        rejectedRaw(big.toString(), "demasiado largo");
    }

    @Test(expected = IllegalArgumentException.class)
    public void exigeClientesPermitidos() {
        new KeycloakTokenVerifier(TestKeys.ISSUER, TestKeys.AUDIENCE, Collections.<String>emptySet(),
                TestKeys.COMPONENT, 30, new StaticPublicKeyProvider(keys.publicKeyBase64()));
    }

    @Test(expected = IllegalArgumentException.class)
    public void exigeComponenteSsoSuma() {
        new KeycloakTokenVerifier(TestKeys.ISSUER, TestKeys.AUDIENCE, Collections.singleton(TestKeys.CLIENT),
                " ", 30, new StaticPublicKeyProvider(keys.publicKeyBase64()));
    }

    private void rejected(JWTCreator.Builder builder, String reason) {
        rejectedRaw(keys.sign(builder), reason);
    }

    private void rejectedRaw(String token, String reason) {
        try {
            verifier.verify(token);
            fail("debía rechazarse: " + reason);
        } catch (InvalidKeycloakTokenException e) {
            assertTrue("motivo: " + e.getMessage(), e.getMessage().contains(reason));
            assertTrue("el motivo no debe incluir el token", !e.getMessage().contains(token));
        }
    }
}
