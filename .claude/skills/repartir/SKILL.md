---
name: repartir
description: Flujo de trabajo en 4 pasos: plan aprobado por el usuario, lectura con Explore, ejecución por pasos con escritor y revisión final con vigilador.
---

Flujo "repartir". Sigue estos pasos en orden.

1. **Plan.** Escribe el plan en pasos cortos (cada paso: objetivo, archivo(s), verificación). Muéstraselo al usuario y espera su aprobación explícita. No ejecutes nada antes.

2. **Lectura.** Con el plan aprobado, lanza el agente `Explore` (solo lectura) para leer y buscar lo que haga falta. Pídele referencias `ruta:línea`, no volcados completos.

3. **Ejecución.** Para cada paso del plan, lanza el agente `escritor` con instrucciones claras y autocontenidas: qué cambiar, en qué archivo, qué no tocar y cómo verificarlo. Revisa el resultado de cada paso antes de pasar al siguiente.

4. **Revisión final.** Cuando todos los pasos estén hechos, pasa el conjunto por el agente `vigilador`. Entrega al usuario su reporte junto con el resultado.

**Regla de parada:** si un paso falla dos veces, detente. No sigas con el siguiente paso. Dile al usuario qué paso falló, por qué y qué intentaste.

No hagas commits ni push salvo que el usuario lo pida explícitamente.
