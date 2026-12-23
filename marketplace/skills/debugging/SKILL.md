---
name: debugging
description: Proceso sistemático para encontrar la causa raíz de un bug antes de cambiar código.
---
# Depurar con método

1. **Reproduce** con el caso más pequeño posible. Sin reproducción, no hay arreglo fiable.
2. **Lee el error completo**: mensaje, traza y el primer fichero propio de la traza.
3. **Acota**: ¿desde cuándo? (`git log`, `git bisect`). ¿Con qué datos? ¿En qué entorno?
4. **Hipótesis** una a una, con un experimento que la confirme o la descarte (log temporal, test, depurador).
5. **Causa raíz**: pregunta "¿por qué?" hasta llegar a algo que, si cambia, el bug no puede ocurrir.
6. **Arreglo mínimo + test de regresión** que falle antes y pase después.
7. **Limpia** los logs temporales y resume: síntoma, causa, arreglo y verificación.

Evita: cambiar varias cosas a la vez, "arreglar" el síntoma (try/catch vacío, reintentos) o dar por bueno algo que no has visto pasar.
