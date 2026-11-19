package bo.gob.aduana.sga.sso.keycloak;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class StaticPublicKeyProviderTest {

    private final TestKeys keys = new TestKeys("kid-1");

    @Test
    public void aceptaBase64ComoLoMuestraLaConsola() {
        assertEquals(keys.publicKey, new StaticPublicKeyProvider(keys.publicKeyBase64()).publicKey("x"));
    }

    @Test
    public void aceptaPem() {
        String pem = "-----BEGIN PUBLIC KEY-----\n" + keys.publicKeyBase64() + "\n-----END PUBLIC KEY-----\n";
        assertEquals(keys.publicKey, new StaticPublicKeyProvider(pem).publicKey(null));
    }

    @Test(expected = IllegalArgumentException.class)
    public void rechazaClaveInvalida() {
        new StaticPublicKeyProvider("no-es-una-clave");
    }

    @Test(expected = IllegalArgumentException.class)
    public void rechazaClaveVacia() {
        new StaticPublicKeyProvider("  ");
    }
}
