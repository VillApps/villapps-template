# Cuando un paso de IA no responde

Cada regla con la que falla un paso que resuelve la IA, qué pasó y qué puede hacer la persona. Pertenece a `ai-step.md`.

`runAiStep` (y `ctx.run` en una acción) lanza el error del motor; `aiStepRule(error)` da su regla. Detén el proceso y di
por qué; nunca pongas un valor que la IA no dio.

| Regla | Qué pasó | Qué puede hacer la persona |
|---|---|---|
| `denied` | El paso, o un registro que lee, no está concedido | Concederlo en la pantalla de permisos del motor |
| `ai_client_not_chosen` | No hay una IA elegida para pasos en esta máquina | Elegir una en la pantalla «Pasos con IA» del motor |
| `ai_client_not_installed` | La IA elegida no está en esta máquina | Instalarla, o elegir otra |
| `ai_client_not_signed_in` | La IA elegida no tiene la sesión iniciada | Iniciar su sesión y volver a intentar |
| `ai_client_failed` | La IA no contestó como se esperaba | Volver a intentar más tarde |
| `ai_step_answer_invalid` | Ninguna respuesta tuvo la forma declarada | Aclarar las instrucciones, el criterio o el `output` |
| `ai_step_timeout` | Se acabó el tiempo (`timeout_seconds`) | Volver a intentar, o subir el tiempo |
| `ai_step_daily_limit` | La app gastó sus corridas de las últimas 24 horas | Esperar, o subir el límite en «Pasos con IA» |
| `ai_step_busy` | Todos los lugares de la app siguieron ocupados | Volver a intentar en un momento |
