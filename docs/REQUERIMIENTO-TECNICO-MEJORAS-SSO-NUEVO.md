REGISTRO DE REQUERIMIENTOS FUNCIONALES

Código: R-212
Versión:
Sistema / Aplicación / Módulo: Portal SUMA UX / SSO nuevo (ssu-mtr-portalsso-front)

1. DATOS DEL REQUERIMIENTO

Solicitante: WILLMER ROBERTO ALBARRACIN GUTIERREZ
Gerencia o Unidad: GNTI/DIDS
Sistema / Aplicación / Módulo: Portal SUMA — SSO nuevo (front Angular)
Fecha Solicitud / Fecha Aprobación: 16/12/2026 /

Nota: Queda fuera de este requerimiento Keycloak e integración de identidad híbrida (compete a otro responsable).

2. CARACTERÍSTICAS DEL REQUERIMIENTO

Mejoras de experiencia y usabilidad del SSO nuevo (login, accesos, portal y gestor de menú).

1. Contraste y legibilidad (tema claro / oscuro)

Problema observado: En tema claro, varios controles del portal y del gestor de menú (botones, iconos, badges, chips de roles) quedan con poco contraste y resultan difíciles de leer o de localizar.

Impacto: Dificulta el uso diario, aumenta errores de clic y da una percepción de interfaz incompleta o “rota” en modo claro.

Cambio requerido:
• Asegurar legibilidad de textos, iconos y botones en tema claro y oscuro.
• Mantener coherencia de bordes, badges y estados (activo, baja, acción primaria, peligro).

Criterio de aceptación:
• Recorrer login, portal y menú admin en tema claro: ningún control crítico ilegible.
• Misma revisión en tema oscuro sin pérdida de contraste.

2. Formularios: labels y placeholders

Problema observado: En varios formularios (inputs y selects), el nombre del campo (label) se pisa con el texto de ayuda o placeholder, volviendo ilegible el campo.

Impacto: Confusión al llenar formularios del hub / operadores; riesgo de datos incompletos o mal interpretados.

Cambio requerido:
• Evitar que label y placeholder se muestren a la vez de forma solapada.
• El texto de ayuda debe aparecer solo cuando no interfiera con el label (por ejemplo al enfocar o cuando el label ya está en el borde).

Criterio de aceptación:
• Abrir formularios del hub público / operadores con campos vacíos: se lee el label; no hay texto encima.
• Al enfocar el campo, se puede ver el ejemplo/ayuda sin tapar el label.

3. Interacción y rendimiento visual

Problema observado: Falta un feedback uniforme al pasar el mouse sobre botones y tarjetas; cuando se agrega movimiento, a veces se siente lento junto al fondo de partículas.

Impacto: La interfaz se percibe rígida o, si se anima en exceso, poco fluida y cansadora.

Cambio requerido:
• Incorporar un feedback suave al hover (elevación / zoom leve) en controles principales del SSO nuevo.
• Asegurar que ese efecto no degrade el rendimiento con el fondo animado activo.
• Respetar la preferencia del sistema de reducir movimiento.

Criterio de aceptación:
• Hover perceptible en login, portal (cubos/menú) y gestor de menú.
• Con partículas encendidas, el hover se siente fluido (sin “trabado” evidente).

4. Gestor de menú

Problema observado: En el administrador de menú, botones de orden, iconos de grupo, badges y filas de edición se ven mal alineados o poco visibles en tema claro, dificultando ordenar y editar opciones.

Impacto: Mayor tiempo para administrar el menú; riesgo de errores al guardar o reordenar.

Cambio requerido:
• Mejorar visibilidad y alineación de controles de edición y orden.
• Mantener acciones (guardar, baja/reactivación, roles) claramente distinguibles.

Criterio de aceptación:
• En tema claro, se identifican y usan sin dificultad orden, guardar y baja/reactivación.
• Filas de grupo/opción se ven alineadas y legibles.

5. Controles de acceso (login)

Problema observado: En login, algunos controles (método de verificación, checkbox de dispositivo de confianza, iconos de botones secundarios) tienen tamaño o contraste insuficiente.

Impacto: Fricción en el primer ingreso; peores condiciones de usabilidad en pantallas claras.

Cambio requerido:
• Ajustar tamaño/contraste de checkbox y controles de método de verificación.
• Unificar feedback hover con el resto del SSO nuevo.
• Mantener CTA y acciones secundarias claras según tema.

Criterio de aceptación:
• Checkbox usable; Correo/Autenticador con hover claro.
• Login usable en claro y oscuro sin iconos “fantasma”.

Resumen para estimación / seguimiento

1 — Contraste y legibilidad tema claro/oscuro — Mejora UX / accesibilidad
2 — Labels y placeholders sin solapamiento — Bug UX / formularios
3 — Interacción y rendimiento visual — Mejora UX / rendimiento
4 — Usabilidad del gestor de menú — Mejora UX / admin
5 — Controles de acceso (login) — Mejora UX

3. RESPALDO DEL REQUERIMIENTO

Portal SUMA unificado — mejoras de experiencia del SSO nuevo (front).
Referencias internas: docs/PORTAL-UNIFICADO.md, docs/ENTRADA-PORTAL.md, docs/menu-v2/README.md.

Completar con SAC / ticket / nota de solicitud cuando exista.

4. FIRMAS DEL ET

PAD (Análisis y Diseño):
PDS (Desarrollo de Sistemas):
PCC (Control de Calidad):
US (Unidad Solicitante):
