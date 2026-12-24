# Un programa de Python con sus bibliotecas o un modelo

Cómo empacar para `ctx.program` un programa de Python con bibliotecas (`numpy`, `torch`) o un modelo con sus pesos.
Pertenece a `function-ctx.md`. Comprobado con TimesFM 2.5: 5904 archivos y 1.5 GB, 10 segundos o más por llamada
según lo ocupada que esté la Mac.

## Armar el paquete

Todo va dentro de `app/programs/<name>/`: el intérprete, las bibliotecas, los pesos y `main.py`. Usa un Python reubicable
(python-build-standalone, el que baja `uv`), porque el del sistema, el de Homebrew y un `venv` dependen de rutas de fuera.

```sh
W=app/programs/forecast; mkdir -p $W
tar -xzf cpython-3.11-aarch64-apple-darwin-install_only_stripped.tar.gz -C $W --strip-components 1
uv pip install --python $W/bin/python3.11 --target $W/site --link-mode copy -r requirements.txt
rm -rf $W/include $W/share $W/lib/python3.11/{test,site-packages,config-3.11-darwin}
find $W -type d \( -name __pycache__ -o -name tests \) -prune -exec rm -rf {} +
find $W -type l -delete
```

- **Solo archivos normales.** Un enlace, simbólico o duro, se rechaza. Quita además lo que no uses.
- **Nombres**: los que usen las bibliotecas, con espacios, signos y letras de cualquier alfabeto. Se rechazan `\`,
  `:`, los caracteres de control y los que cambian el orden del texto. Un archivo que falte en `files` no le llega al
  programa.
- **`function.json` pesa hasta `definition_max_bytes`** de `app/limits.json`: con el valor inicial de 1 MiB caben unos
  8000 archivos si lo escribes sin sangrías. Genera `files` con un script que recorra la carpeta y calcule cada
  SHA-256, nunca a mano.

## Escribir `main.py`

```python file=app/programs/forecast/main.py
import json, os, sys
sys.path.insert(0, os.path.abspath("site"))  # the engine starts Python with -I -S -B
import numpy as np

data = json.load(sys.stdin)
json.dump({"mean": float(np.mean(data["series"]))}, sys.stdout)
```

- Sin otros procesos, sin red si no la declara (abajo), y solo escribe en su carpeta de salida (abajo): carga los pesos de una carpeta del
  paquete y apaga lo que descarga, compila o guarda caché (en TimesFM, `torch_compile=False`).
- Por la salida estándar sale un solo valor JSON, de hasta `action_output_max_bytes` de `app/limits.json` (1 MiB si no
  lo declaras). Una biblioteca que imprima ahí lo rompe: manda sus mensajes a `sys.stderr`.
- **Si falla**, las últimas líneas de la salida de errores, con el rastro del error, quedan en la bitácora de la corrida
  (tantas como `action_log_max_lines`) y el error trae `exit_code` o `signal` en `details`. Las llaves de la acción salen
  tachadas. También puedes probarlo fuera del motor, con la misma orden:

```sh
cd app/programs/forecast && echo '{"series":[1,2,3]}' | env -i ./bin/python3.11 -I -S -B -c \
  "exec(compile(open('main.py','rb').read(),'main.py','exec'))"
```

## Archivos de salida

Para un Excel, un PDF o una imagen, escribe el archivo en la carpeta de la variable `VILLAPPS_OUTPUT` (`tempfile` también
la usa) y contesta su nombre:

```python file=app/programs/report/main.py
import json, os, sys
sys.path.insert(0, os.path.abspath("site"))
from openpyxl import Workbook

book = Workbook()
for row in json.load(sys.stdin)["rows"]:
    book.active.append(row)
book.save(os.path.join(os.environ["VILLAPPS_OUTPUT"], "report.xlsx"))
json.dump({"file": "report.xlsx"}, sys.stdout)
```

```js file=app/functions/monthly_report/main.js
export default async (ctx) => {
  const { file } = await ctx.program('report', { rows: ctx.input.rows })
  return ctx.files.attach({ file, screen: 'app.reports', field: 'sheet', values: { title: file } })
}
```

- La pantalla va en `asks.writes` y el campo debe admitir ese formato. Rigen los permisos de quien corre la acción; sin
  ellos no se publica nada.
- Solo archivos normales, sin enlaces, cada uno de hasta `file_max_bytes`. El motor los lee por partes, así que no
  cuentan en `memory_mib`. El programa se detiene si al disco del equipo le queda 1 GiB libre.
- Los programas de una misma corrida comparten la carpeta, y se borra al terminar. Lo que no adjuntes se pierde.

## Salir a la red

Declara `"network": true` en el programa y las direcciones en `asks.hosts`, con su puerto. Llega a esas y a ninguna otra:

```text
"asks": {
  "hosts": ["api.example.com:443"],
  "programs": { "prices": { "runtime": "python", "network": true, "executable": "bin/python3.11", "files": {} } }
}
```

- **Por la salida del motor.** El programa la recibe con su credencial en `HTTP_PROXY`, `HTTPS_PROXY` y `ALL_PROXY`; una
  conexión directa se niega. `urllib`, `requests`, `httpx` y el `fetch` de Node 24 las leen solos. Otra biblioteca puede
  pedir que le pases el proxy.
- **Reglas de `ctx.http`** (`function-http.md`): host y puerto exactos, una dirección privada solo escrita como IP, y cada
  redirección se revisa: agrega también la dirección a la que lleva.
- **Certificados.** No ve los del sistema: incluye `certifi` en el paquete. `requests` y `httpx` lo usan solos; con
  `urllib`, pasa `context=ssl.create_default_context(cafile=certifi.where())`.
- **Llaves.** `ctx.secret` no funciona aquí: al programa le llega una marca, no la llave. Lo que la necesite, pídelo con
  `ctx.http` y pásale el resultado.
- **Si no conecta**, la bitácora de la corrida dice cada destino y por qué se negó.

## Memoria, tiempo y aprobación

- **Memoria.** `memory_mib` de `app/limits.json` cubre el pico del programa más el intérprete de JavaScript. Al
  cargar, los pesos pueden contar dos veces: TimesFM, con pesos de 0.9 GB, llega a 2 GB; pide 3072. El equipo permite
  la mitad de su memoria física, salvo que quien lo administra fije otro `memory_mib` en `data/limits.json` de la
  carpeta del motor.
- **Tamaño y tiempo.** El paquete entero cabe en `file_max_bytes` (2047 MiB sin perfil). Cada llamada lo clona (o lo
  copia, si el disco no sabe clonar), revisa sus huellas y vuelve a cargar el modelo: manda todas las series en una
  sola llamada. Los 60 segundos de una acción sin perfil pueden no alcanzar: sube `action_timeout_seconds`.
- **Aprobación.** Lee el `hash` con `listFunctions`; ahí ves hasta 20 archivos por programa y el total en `files_total`.
  Prepara `approveFunction` con ese `hash`. El dueño ve en su bandeja todos los archivos y los permisos, y la confirma.
