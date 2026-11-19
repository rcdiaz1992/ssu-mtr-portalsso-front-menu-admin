package bo.gob.aduana.sga.sso.keycloak;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import com.sun.net.httpserver.HttpServer;

public class JwksPublicKeyProviderTest {

    private final TestKeys sig = new TestKeys("sig-1");
    private final TestKeys enc = new TestKeys("enc-1");
    private final AtomicReference<String> body = new AtomicReference<>();
    private final AtomicInteger status = new AtomicInteger(200);
    private final AtomicInteger delayMs = new AtomicInteger(0);
    private final AtomicInteger requests = new AtomicInteger();
    private HttpServer server;
    private String url;

    @Before
    public void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/realms/suma/protocol/openid-connect/certs", exchange -> {
            requests.incrementAndGet();
            try {
                Thread.sleep(delayMs.get());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] bytes = body.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status.get(), bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/suma/protocol/openid-connect/certs";
        body.set(jwks(sig.jwk("sig", "RS256"), enc.jwk("enc", "RSA-OAEP")));
    }

    @After
    public void stop() {
        server.stop(0);
    }

    @Test
    public void resuelvePorKidEIgnoraLaClaveDeCifrado() throws Exception {
        JwksPublicKeyProvider provider = provider(60);

        assertEquals(sig.publicKey, provider.publicKey("sig-1"));
        assertEquals(sig.publicKey, provider.publicKey("sig-1"));
        assertEquals("se cachea", 1, requests.get());
        rejected(provider, "enc-1", InvalidKeycloakTokenException.class);
    }

    @Test
    public void kidDesconocidoNoGeneraUnaConsultaPorToken() {
        JwksPublicKeyProvider provider = provider(60);

        for (int i = 0; i < 5; i++) {
            rejected(provider, "inventado-" + i, InvalidKeycloakTokenException.class);
        }
        assertEquals(1, requests.get());
    }

    @Test
    public void tomaLaClaveNuevaTrasUnaRotacion() throws Exception {
        JwksPublicKeyProvider provider = provider(0);
        assertEquals(sig.publicKey, provider.publicKey("sig-1"));

        TestKeys rotated = new TestKeys("sig-2");
        body.set(jwks(rotated.jwk("sig", "RS256")));

        assertEquals(rotated.publicKey, provider.publicKey("sig-2"));
    }

    @Test
    public void errorDelServidorEsFalloCerradoComoNoDisponible() {
        status.set(500);
        JwksPublicKeyProvider provider = provider(60);

        rejected(provider, "sig-1", KeycloakUnavailableException.class);
        rejected(provider, "sig-1", KeycloakUnavailableException.class);
        assertEquals("no reintenta dentro de la ventana", 1, requests.get());
    }

    @Test
    public void timeoutDeLecturaEsFalloCerrado() {
        delayMs.set(1500);
        JwksPublicKeyProvider provider = new JwksPublicKeyProvider(url, true, 500, 300, 60);

        rejected(provider, "sig-1", KeycloakUnavailableException.class);
    }

    @Test
    public void jwksInvalidoEsFalloCerrado() {
        body.set("<html>no es json</html>");
        rejected(provider(60), "sig-1", KeycloakUnavailableException.class);
    }

    @Test
    public void rechazaHttpSalvoQueSePermitaExplicitamente() {
        try {
            new JwksPublicKeyProvider(url, false, 1000, 1000, 60);
            fail("http sin allowHttp debía rechazarse");
        } catch (IllegalArgumentException e) {
            assertTrue(e.getMessage().contains("HTTPS"));
        }
    }

    @Test
    public void exigeKid() {
        rejected(provider(60), null, InvalidKeycloakTokenException.class);
        assertEquals(0, requests.get());
    }

    @Test
    public void verificaUnTokenDeExtremoAExtremo() throws Exception {
        KeycloakTokenVerifier verifier = new KeycloakTokenVerifier(TestKeys.ISSUER, TestKeys.AUDIENCE,
                java.util.Collections.singleton(TestKeys.CLIENT), TestKeys.COMPONENT, 30, provider(60));

        KeycloakIdentity id = verifier.verify(sig.sign(sig.accessToken()
                .withClaim(KeycloakTokenVerifier.CLAIM_NOMBRE_USUARIO, "Tecnopor")
                .withClaim(KeycloakTokenVerifier.CLAIM_TIPO, "EXTERNO")));

        assertEquals("Tecnopor", id.getNombreUsuario());
        assertEquals("EXTERNO", id.getTipo());
    }

    private JwksPublicKeyProvider provider(long minRefreshSeconds) {
        return new JwksPublicKeyProvider(url, true, 1000, 1000, minRefreshSeconds);
    }

    private static String jwks(String... keys) {
        return "{\"keys\":[" + String.join(",", keys) + "]}";
    }

    private static void rejected(JwksPublicKeyProvider provider, String kid,
            Class<? extends InvalidKeycloakTokenException> expected) {
        try {
            provider.publicKey(kid);
            fail("debía rechazarse");
        } catch (InvalidKeycloakTokenException e) {
            assertEquals(expected, e.getClass());
        }
    }
}
