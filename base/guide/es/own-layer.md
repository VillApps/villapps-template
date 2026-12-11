# Agregar algo a un sistema comprado

Cuando la app es una **instancia de un sistema** que hizo alguien más, sus archivos son una versión publicada, de solo
lectura: no hay `app/` que editar. Lo que el cliente agrega va en la **capa propia** de la instancia: una carpeta
aparte que el dueño elige y aprueba. Hoy el motor ofrece esa opción, en su pantalla, solo en un sistema con licencia
(`licensed-system.md`); en uno sin licencia el dueño no la tiene a la mano. Ni una IA ni la página de la app eligen, cambian o quitan
esa carpeta; una IA solo escribe los archivos de adentro. El registro de la instancia es el sistema más la capa propia.

## Dónde va cada cosa

En la carpeta aprobada hay una carpeta `own/`, con la forma de `app/`, y los ids son `own.<nombre>`:

```text
own/screens/extra_notes/screen.json    own.extra_notes
own/queries/notes_of_day.json          own.notes_of_day
own/tools/notes_of_day.json            own.notes_of_day
own/functions/tidy/function.json       own.tidy
own/menus/extra.json                   own.extra
```

```text
{
  "kind": "screen",
  "id": "own.extra_notes",
  "title": { "en": "Extra notes", "es": "Notas extra" },
  "table": "extra_notes",
  "fields": [{ "name": "note", "label": { "en": "Note", "es": "Nota" }, "type": "text", "required": true }],
  "list": { "columns": ["note"] }
}
```

El motor lee solo lo que se guarda ahí, como con cualquier app, y cada pantalla propia concedida aparece al final del
menú de la app, sin un menú propio (`own/menus/` es para rótulos, iconos y grupos). Sirven todas las clases de átomo
menos la ficha de la app, las entradas, las cargas y las fuentes externas, y la `view` de una pantalla es `capture`: la página es la del sistema, así que aquí no hay código para la página, tampoco un
`panel`. Sus campos son los de siempre: archivos, fotos, moneda, códigos, lugares y aparatos también.
Los permisos se conceden a los átomos propios como a cualquier otro (`permissions.md`): poner un archivo ahí no concede
nada.

## Qué se rechaza

La app sigue con la última versión válida, y `status` dice el archivo y la regla:

| Regla | Qué rechaza |
|---|---|
| `layer_locked_atom` | un átomo cuyo id, alias o tabla es del sistema, un archivo de átomo bajo `app/` o `base/` de la carpeta propia, o una entrada, carga o fuente propia |
| `layer_app_card` | un `app.json` |
| `layer_license_key` | una clave `license` en el primer nivel de un archivo de átomo o de un JSON suelto de `own/` |
| `layer_custom_view` | una pantalla con `"view": "custom"` o con `panel` |

No busques cómo darle la vuelta: redefinir lo que trae el sistema es de quien lo hace. Dile a la persona qué no te deja
cambiar el sistema y propón qué se puede agregar a su lado.

## Con licencia

Si el sistema tiene licencia (`licensed-system.md`), un plan nunca deja fuera átomos propios, pero vencida la licencia la
capa propia queda en solo lectura como lo demás, y quien no tiene lugar tampoco guarda ahí. Nada de la capa propia la
levanta, y una IA nunca activa una licencia ni reparte lugares: lo hace el dueño, en las pantallas del motor.

Si falta `own/`, sigue lo último válido: para quitarlo todo se vacía `own/`. El dueño puede quitar la carpeta: sus
archivos se quedan en el disco, y lo que tiene datos espera a la persona (`data-loss.md`).
