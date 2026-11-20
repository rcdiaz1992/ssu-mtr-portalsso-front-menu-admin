package bo.gob.aduana.sga.sso.controller;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;

import bo.gob.aduana.sga.sso.bean.TokenBean;
import bo.gob.aduana.sga.sso.keycloak.InvalidKeycloakTokenException;
import bo.gob.aduana.sga.sso.keycloak.KeycloakCanjeConfiguration;
import bo.gob.aduana.sga.sso.keycloak.KeycloakIdentity;
import bo.gob.aduana.sga.sso.keycloak.KeycloakUnavailableException;
import bo.gob.aduana.sga.sso.model.JsonResult;
import bo.gob.aduana.sga.sso.model.Usuario.Tipo;
import bo.gob.aduana.sga.sso.service.SesionService;
import bo.gob.aduana.sga.sso.service.UsuarioService;
import bo.gob.aduana.sga.sso.util.JwtUtils;

/**
 * Canje del access token de Keycloak por la sesión SUMA (contrato en docs/canje-keycloak/README.md).
 *
 * El usuario ya se autenticó en Keycloak (contraseña SUMA + código por correo); aquí no se recibe ni
 * se valida contraseña. La sesión se crea igual que en el login clásico, así que credentialPortal,
 * roles, menú y módulos legacy funcionan sin cambios.
 */
@Controller
@Transactional
public class KeycloakSesionRESTController {

    private static final Set<String> OPERADORES = Collections.unmodifiableSet(
            new HashSet<String>(Arrays.asList("IP", "OPE2", "OPE3", "NP")));

    private final Logger logger = LoggerFactory.getLogger(KeycloakSesionRESTController.class);

    @Autowired
    private KeycloakCanjeConfiguration canje;

    @Autowired
    private SesionService sesionService;

    @Autowired
    private UsuarioService usuarioService;

    @Autowired
    private JwtUtils jwtUtils;

    @RequestMapping(value = "/rest/keycloak/sesion/{codigo}", method = RequestMethod.POST)
    public ResponseEntity<JsonResult> canjear(@PathVariable String codigo,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "operador", required = false) String operador) {

        if (!canje.isEnabled()) {
            return respuesta(HttpStatus.SERVICE_UNAVAILABLE, "El ingreso con Keycloak no está habilitado.");
        }
        if (!canje.allowsCodigo(codigo)) {
            return respuesta(HttpStatus.FORBIDDEN, "Módulo no habilitado para el ingreso con Keycloak.");
        }
        if (operador != null && !OPERADORES.contains(operador.toUpperCase())) {
            return respuesta(HttpStatus.BAD_REQUEST, "Operador no válido.");
        }

        KeycloakIdentity identidad;
        try {
            identidad = canje.getVerifier().verifyAuthorizationHeader(authorization);
        } catch (KeycloakUnavailableException e) {
            logger.error("Canje Keycloak: claves del realm no disponibles ({})", e.getMessage());
            return respuesta(HttpStatus.SERVICE_UNAVAILABLE,
                    "Servicio de autenticación no disponible. Intente más tarde.");
        } catch (InvalidKeycloakTokenException e) {
            logger.warn("Canje Keycloak rechazado: {}", e.getMessage());
            return respuesta(HttpStatus.UNAUTHORIZED, "La sesión de Keycloak no es válida o expiró.");
        }

        Tipo tipo = Tipo.valueOf(identidad.getTipo());
        String nombreUsuario = identidad.getNombreUsuario();

        // A diferencia del login clásico, el operador se verifica antes de crear la sesión.
        if (tipo == Tipo.EXTERNO && operador != null && !"NP".equalsIgnoreCase(operador)) {
            JsonResult verificacion = usuarioService.verificarTipoOperador(nombreUsuario, operador);
            if (!Boolean.TRUE.equals(verificacion.getSuccess())) {
                return respuesta(HttpStatus.FORBIDDEN, String.valueOf(verificacion.getResult()));
            }
        }

        TokenBean tokenBean = sesionService.loginFederado(codigo, nombreUsuario, tipo);
        if (tokenBean == null) {
            logger.warn("Canje Keycloak: sin usuario HABILITADO en SGA_AUTH para el sub {}", identidad.getSubject());
            return respuesta(HttpStatus.FORBIDDEN, "No se pudo abrir la sesión SUMA para este usuario.");
        }
        tokenBean.setJwt(jwtUtils.getJWTToken(nombreUsuario, tokenBean.getToken()));

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("token", tokenBean.getToken());
        result.put("url", tokenBean.getUrl());
        result.put("jwt", tokenBean.getJwt());
        result.put("nombreUsuario", nombreUsuario);
        result.put("tipo", tipo.name());
        logger.info("Canje Keycloak: sesión SUMA abierta para {} ({}, cliente {})",
                new Object[] { nombreUsuario, tipo, identidad.getClientId() });
        return new ResponseEntity<JsonResult>(new JsonResult(true, result), sinCache(), HttpStatus.OK);
    }

    private static ResponseEntity<JsonResult> respuesta(HttpStatus status, String mensaje) {
        return new ResponseEntity<JsonResult>(new JsonResult(false, mensaje), sinCache(), status);
    }

    private static HttpHeaders sinCache() {
        HttpHeaders headers = new HttpHeaders();
        headers.setCacheControl("no-store");
        headers.setPragma("no-cache");
        return headers;
    }
}
