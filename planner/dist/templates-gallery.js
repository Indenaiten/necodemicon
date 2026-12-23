// Galería de plantillas de issue que trae Necodemicon (se crean con el proyecto y se pueden añadir después desde
// Ajustes → Plantillas). Usan lo que entiende el editor: avisos, desplegables, columnas, tablas y checklist.
// Generado: editar con cuidado (las descripciones usan Markdown con HTML de bloques).
export const TEMPLATE_GALLERY = [
    {
        "slug": "bug",
        "name": "Bug",
        "description": "Algo no funciona como debería: cómo reproducirlo, qué se esperaba y en qué entorno.",
        "type": "bug",
        "priority": "high",
        "propOrder": [
            "priority",
            "assignee",
            "type",
            "sprint",
            "labels",
            "repos",
            "due",
            "reporter",
            "parent",
            "points",
            "start"
        ],
        "tasks": [
            "[ ] Reproducirlo",
            "[ ] Escribir un test que falle",
            "[ ] Arreglarlo",
            "[ ] Comprobarlo en el entorno donde fallaba"
        ],
        "body": "## Qué pasa\n\n<!-- Una frase: qué falla y a quién afecta. -->\n\n## Pasos para reproducir\n\n1. \n2. \n3. \n\n<div class=\"columns\">\n\n<div class=\"column\">\n\n### Resultado esperado\n\n</div>\n\n<div class=\"column\">\n\n### Resultado actual\n\n</div>\n\n</div>\n\n## Entorno\n\n| | |\n| --- | --- |\n| Versión / commit | |\n| Navegador / SO | |\n| Entorno | producción / preproducción / local |\n| Frecuencia | siempre / a veces / una vez |\n\n<details><summary>Logs y capturas</summary>\n\n```text\n\n```\n\n</details>\n\n> 💡 **Consejo:** adjunta una captura o un vídeo corto (botón Adjuntar); suele ahorrar más tiempo que cualquier explicación.\n"
    },
    {
        "slug": "historia",
        "name": "Historia de usuario",
        "description": "Una necesidad desde el punto de vista de quien la usa, con criterios de aceptación.",
        "type": "story",
        "priority": "medium",
        "tasks": [
            "[ ] Diseño revisado",
            "[ ] Implementado",
            "[ ] Tests",
            "[ ] Documentado",
            "[ ] Demo al equipo"
        ],
        "body": "Como **[rol]** quiero **[objetivo]** para **[beneficio]**.\n\n## Criterios de aceptación\n\n- **Dado** … **cuando** … **entonces** …\n- **Dado** … **cuando** … **entonces** …\n\n<div class=\"columns\">\n\n<div class=\"column\">\n\n### Dentro del alcance\n\n- \n\n</div>\n\n<div class=\"column\">\n\n### Fuera del alcance\n\n- \n\n</div>\n\n</div>\n\n## Diseño\n\n<!-- Enlace al diseño o capturas. -->\n\n<details><summary>Notas técnicas</summary>\n\n</details>\n"
    },
    {
        "slug": "spike",
        "name": "Investigación (spike)",
        "description": "Responder una pregunta concreta en un tiempo acotado antes de comprometerse.",
        "type": "task",
        "priority": "medium",
        "title": "Investigar: ",
        "points": 2,
        "tasks": [
            "[ ] Definir la pregunta y el criterio para decidir",
            "[ ] Probar las opciones",
            "[ ] Escribir la conclusión",
            "[ ] Crear y vincular las issues que salgan"
        ],
        "body": "## Pregunta a responder\n\n<!-- Una pregunta que se pueda contestar con sí/no o eligiendo una opción. -->\n\n> ⚠️ **Atención:** tiempo máximo: **2 días**. Si no da tiempo, se para y se comenta lo que se sabe.\n\n## Opciones\n\n| Opción | A favor | En contra | Coste |\n| --- | --- | --- | --- |\n| A | | | |\n| B | | | |\n\n## Conclusión\n\n<!-- La recomendación y por qué. Crea las issues que salgan de aquí y vincúlalas. -->\n"
    },
    {
        "slug": "deuda-tecnica",
        "name": "Deuda técnica",
        "description": "Mejorar código o infraestructura que hoy frena al equipo, con su riesgo y su beneficio.",
        "type": "task",
        "priority": "medium",
        "labels": [
            "deuda-tecnica"
        ],
        "tasks": [
            "[ ] Acotar el alcance",
            "[ ] Cubrir con tests lo que se va a tocar",
            "[ ] Hacer el cambio",
            "[ ] Medir la mejora"
        ],
        "body": "## Situación actual\n\n<!-- Qué hay hoy y qué problema causa (lentitud, errores, miedo a tocarlo…). -->\n\n## Propuesta\n\n## Beneficio y riesgo\n\n<div class=\"columns\">\n\n<div class=\"column\">\n\n### Si lo hacemos\n\n- \n\n</div>\n\n<div class=\"column\">\n\n### Si no lo hacemos\n\n- \n\n</div>\n\n</div>\n\n> ℹ️ **Nota:** si toca mucho código, trocéalo en subtareas que se puedan subir por separado.\n"
    },
    {
        "slug": "epica",
        "name": "Épica",
        "description": "Un objetivo grande que agrupa varias historias, con métricas de éxito y fases.",
        "type": "epic",
        "priority": "medium",
        "body": "## Objetivo\n\n<!-- Qué cambia para el usuario o el negocio cuando esté hecha. -->\n\n## Cómo sabremos que ha funcionado\n\n| Métrica | Hoy | Objetivo |\n| --- | --- | --- |\n| | | |\n\n<div class=\"columns\">\n\n<div class=\"column\">\n\n### Incluye\n\n- \n\n</div>\n\n<div class=\"column\">\n\n### No incluye\n\n- \n\n</div>\n\n</div>\n\n## Fases\n\n1. **MVP:** \n2. **Mejoras:** \n3. **Pulido:** \n\n## Riesgos y dependencias\n\n- \n\n> 💡 **Consejo:** crea las historias desde el botón «Issue de la épica»; el avance de la épica se calcula con ellas.\n"
    },
    {
        "slug": "incidente",
        "name": "Incidente en producción",
        "description": "Algo está roto en producción ahora mismo: impacto, cronología y acciones.",
        "type": "bug",
        "priority": "highest",
        "labels": [
            "incidente"
        ],
        "title": "Incidente: ",
        "propOrder": [
            "priority",
            "assignee",
            "due",
            "type",
            "labels",
            "repos",
            "sprint",
            "reporter",
            "parent",
            "points",
            "start"
        ],
        "tasks": [
            "[ ] Avisar a los afectados",
            "[ ] Mitigar",
            "[ ] Confirmar que está resuelto",
            "[ ] Comunicar el cierre",
            "[ ] Crear el postmortem y vincularlo"
        ],
        "body": "> ⚠️ **Atención:** primero mitigar, después investigar. Actualiza la cronología a medida que pasan cosas.\n\n## Impacto\n\n| | |\n| --- | --- |\n| Qué falla | |\n| A quién afecta | todos / parte / interno |\n| Desde | AAAA-MM-DD HH:MM |\n| Gravedad | crítica / alta / media |\n\n## Cronología\n\n| Hora | Qué pasó |\n| --- | --- |\n| | Detectado |\n| | Mitigado |\n| | Resuelto |\n\n## Mitigación\n\n## Causa (provisional)\n\n<!-- La definitiva va en el postmortem. -->\n"
    },
    {
        "slug": "postmortem",
        "name": "Postmortem",
        "description": "Qué pasó en un incidente, por qué y qué haremos para que no vuelva a pasar. Sin culpables.",
        "type": "task",
        "priority": "high",
        "labels": [
            "postmortem"
        ],
        "title": "Postmortem: ",
        "tasks": [
            "[ ] Reunir los datos y la cronología",
            "[ ] Reunión con los implicados",
            "[ ] Escribir las acciones como issues",
            "[ ] Compartir el postmortem"
        ],
        "body": "> ℹ️ **Nota:** un postmortem no busca culpables: busca qué en el sistema o el proceso permitió que pasara.\n\n## Resumen\n\n<!-- Dos o tres frases: qué pasó, cuánto duró y a quién afectó. -->\n\n## Cronología\n\n| Hora | Qué pasó |\n| --- | --- |\n| | |\n\n## Causa raíz\n\n<details><summary>Los 5 porqués</summary>\n\n1. ¿Por qué…? \n2. ¿Por qué…? \n3. ¿Por qué…? \n4. ¿Por qué…? \n5. ¿Por qué…? \n\n</details>\n\n<div class=\"columns\">\n\n<div class=\"column\">\n\n### Qué fue bien\n\n- \n\n</div>\n\n<div class=\"column\">\n\n### Qué fue mal\n\n- \n\n</div>\n\n</div>\n\n## Acciones\n\n<!-- Cada acción, una issue vinculada con «causa» desde el incidente. -->\n"
    },
    {
        "slug": "release",
        "name": "Publicación",
        "description": "Sacar una versión: lo que hay que comprobar antes, durante y después.",
        "type": "task",
        "priority": "high",
        "labels": [
            "release"
        ],
        "title": "Publicar v",
        "tasks": [
            "[ ] Congelar cambios",
            "[ ] Tests y revisión en preproducción",
            "[ ] Actualizar el changelog",
            "[ ] Subir la versión y crear el tag",
            "[ ] Desplegar",
            "[ ] Comprobar en producción",
            "[ ] Anunciar la versión"
        ],
        "body": "## Qué incluye\n\n<!-- Enlaza las issues o la vista del sprint. -->\n\n## Notas para los usuarios\n\n- \n\n<details><summary>Plan de vuelta atrás</summary>\n\n1. \n2. \n\n</details>\n\n> 💡 **Consejo:** si algo del checklist no aplica, quítalo; si falta algo, añádelo y mejora la plantilla.\n"
    },
    {
        "slug": "mejora",
        "name": "Mejora",
        "description": "Una propuesta para hacer algo mejor que hoy: problema, propuesta y alternativas.",
        "type": "story",
        "priority": "medium",
        "labels": [
            "mejora"
        ],
        "title": "Mejora: ",
        "body": "## Problema\n\n<!-- Qué cuesta o molesta hoy, con un ejemplo real. -->\n\n## Propuesta\n\n## Alternativas consideradas\n\n- \n\n## ¿Cómo sabremos que mejora?\n"
    },
    {
        "slug": "diseno",
        "name": "Diseño / UX",
        "description": "Diseñar una pantalla o un flujo: objetivo, estados y accesibilidad.",
        "type": "task",
        "priority": "medium",
        "labels": [
            "ux"
        ],
        "tasks": [
            "[ ] Bocetos",
            "[ ] Revisión con el equipo",
            "[ ] Diseño final",
            "[ ] Accesibilidad: contraste, teclado y lectores de pantalla",
            "[ ] Entregado a desarrollo"
        ],
        "body": "## Objetivo\n\n<!-- Qué tiene que conseguir quien use la pantalla. -->\n\n## Referencias\n\n- Diseño: \n- Inspiración: \n\n## Estados de la pantalla\n\n| Estado | Cómo se ve |\n| --- | --- |\n| Vacío | |\n| Cargando | |\n| Con datos | |\n| Error | |\n\n> ℹ️ **Nota:** revisa también el tema oscuro y el móvil.\n"
    },
    {
        "slug": "seguridad",
        "name": "Revisión de seguridad",
        "description": "Revisar una funcionalidad o un cambio con una lista de riesgos habituales.",
        "type": "task",
        "priority": "high",
        "labels": [
            "seguridad"
        ],
        "tasks": [
            "[ ] Autenticación y permisos",
            "[ ] Validación de entradas (inyección, XSS)",
            "[ ] Secretos fuera del código",
            "[ ] Dependencias sin vulnerabilidades conocidas",
            "[ ] Registros sin datos sensibles",
            "[ ] Límites de uso y errores sin detalles internos"
        ],
        "body": "## Qué se revisa\n\n<!-- Funcionalidad, endpoint, PR… -->\n\n## Datos que maneja\n\n<!-- Personales, de pago, credenciales… -->\n\n## Hallazgos\n\n| Riesgo | Gravedad | Issue |\n| --- | --- | --- |\n| | | |\n\n> ⚠️ **Atención:** si encuentras algo grave, no lo detalles aquí si el repositorio es público: abre una issue privada o avisa directamente.\n"
    },
    {
        "slug": "documentacion",
        "name": "Documentación",
        "description": "Escribir o poner al día documentación para un público concreto.",
        "type": "task",
        "priority": "low",
        "labels": [
            "docs"
        ],
        "tasks": [
            "[ ] Índice",
            "[ ] Primer borrador",
            "[ ] Revisión por alguien que no lo conozca",
            "[ ] Publicada"
        ],
        "body": "## Para quién\n\n<!-- Usuarios, equipo nuevo, API… -->\n\n## Qué tiene que poder hacer después de leerla\n\n- \n\n## Dónde va\n\n<!-- README, wiki, web… -->\n"
    },
    {
        "slug": "decision",
        "name": "Decisión (ADR)",
        "description": "Registrar una decisión importante: contexto, opciones y consecuencias.",
        "type": "task",
        "priority": "medium",
        "labels": [
            "decision"
        ],
        "title": "Decidir: ",
        "tasks": [
            "[ ] Contexto escrito",
            "[ ] Opciones comparadas",
            "[ ] Decisión tomada y comunicada"
        ],
        "body": "## Contexto\n\n<!-- Qué problema hay que resolver y qué restricciones hay. -->\n\n## Opciones\n\n<details><summary>Opción A</summary>\n\n- A favor: \n- En contra: \n\n</details>\n\n<details><summary>Opción B</summary>\n\n- A favor: \n- En contra: \n\n</details>\n\n## Decisión\n\n> ✅ **Decidido:** …\n\n## Consecuencias\n\n<!-- Qué cambia, qué deja de valer, qué habrá que revisar más adelante. -->\n"
    },
    {
        "slug": "onboarding",
        "name": "Incorporación",
        "description": "Todo lo que necesita una persona nueva en el equipo durante sus primeros días.",
        "type": "task",
        "priority": "medium",
        "labels": [
            "onboarding"
        ],
        "title": "Incorporación: ",
        "tasks": [
            "[ ] Cuenta y correo",
            "[ ] Accesos al repositorio y herramientas",
            "[ ] Proyecto funcionando en local",
            "[ ] Presentación al equipo",
            "[ ] Primera issue hecha"
        ],
        "body": "## Bienvenida\n\n<!-- Quién le acompaña y con quién hablar para cada cosa. -->\n\n## Primera semana\n\n- Día 1: accesos y equipo\n- Día 2-3: arrancar el proyecto en local\n- Día 4-5: primera issue pequeña\n\n> 💡 **Consejo:** pide a la persona nueva que mejore esta plantilla con lo que le haya faltado.\n"
    }
];
