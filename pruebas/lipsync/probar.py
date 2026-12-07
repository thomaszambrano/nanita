#!/usr/bin/env python3
"""Prueba un Space de Gradio en ZeroGPU: sube foto + audio, pide el video, lo baja.

Uso: python3 -I probar.py <host> <endpoint> <foto> <audio> [json-extra]
Mide el tiempo de cada etapa, que es el dato que decide si la cuota gratuita alcanza.
"""
import json, mimetypes, sys, time, urllib.request, uuid, os

host, endpoint, foto, audio = sys.argv[1:5]
extra = json.loads(sys.argv[5]) if len(sys.argv) > 5 else []
BASE = f"https://{host}.hf.space/gradio_api"
SALIDA = os.path.dirname(os.path.abspath(foto))

print(
    f"[0] cuenta      {'con token (cuota de tu cuenta)' if os.environ.get('HF_TOKEN','').strip() else 'ANONIMA (2 min/dia) - exporta HF_TOKEN'}",
    flush=True,
)


def multipart(campos):
    """campos: lista de (nombre, ruta). Devuelve (cuerpo, content-type)."""
    lim = f"----{uuid.uuid4().hex}"
    partes = []
    for nombre, ruta in campos:
        tipo = mimetypes.guess_type(ruta)[0] or "application/octet-stream"
        cab = (
            f"--{lim}\r\n"
            f'Content-Disposition: form-data; name="{nombre}"; '
            f'filename="{os.path.basename(ruta)}"\r\n'
            f"Content-Type: {tipo}\r\n\r\n"
        ).encode()
        partes += [cab, open(ruta, "rb").read(), b"\r\n"]
    partes.append(f"--{lim}--\r\n".encode())
    return b"".join(partes), f"multipart/form-data; boundary={lim}"


# El token se lee SOLO del entorno: en argv quedaria visible en `ps` para
# cualquier proceso de la maquina. Sin token la cuota es la anonima (2 min/dia).
TOKEN = os.environ.get("HF_TOKEN", "").strip()


def pedir(url, data=None, tipo=None, timeout=900):
    req = urllib.request.Request(url, data=data)
    if tipo:
        req.add_header("Content-Type", tipo)
    if TOKEN:
        req.add_header("Authorization", f"Bearer {TOKEN}")
    req.add_header("User-Agent", "lipsync-feasibility-test/1.0")
    return urllib.request.urlopen(req, timeout=timeout)


# --- 1. subir los dos archivos -------------------------------------------
t0 = time.time()
cuerpo, tipo = multipart([("files", foto), ("files", audio)])
subidos = json.load(pedir(f"{BASE}/upload", cuerpo, tipo, timeout=300))
print(f"[1] subida      {time.time()-t0:6.1f}s  -> {subidos}", flush=True)
ruta_foto, ruta_audio = subidos[0], subidos[1]


def ref(ruta, nombre):
    return {
        "path": ruta,
        "url": f"https://{host}.hf.space/gradio_api/file={ruta}",
        "orig_name": os.path.basename(nombre),
        "meta": {"_type": "gradio.FileData"},
    }


# --- 2. encolar el trabajo -----------------------------------------------
t1 = time.time()
payload = json.dumps({"data": [ref(ruta_foto, foto), ref(ruta_audio, audio)] + extra}).encode()
ev = json.load(pedir(f"{BASE}/call/{endpoint}", payload, "application/json", timeout=120))
eid = ev["event_id"]
print(f"[2] encolado    {time.time()-t1:6.1f}s  -> event {eid}", flush=True)

# --- 3. esperar el resultado (SSE) ---------------------------------------
t2 = time.time()
resp = pedir(f"{BASE}/call/{endpoint}/{eid}", timeout=1800)
resultado, err = None, None
for linea in resp:
    linea = linea.decode("utf-8", "replace").rstrip("\n")
    if not linea:
        continue
    if linea.startswith("event:"):
        evento = linea.split(":", 1)[1].strip()
        continue
    if linea.startswith("data:"):
        crudo = linea[5:].strip()
        if evento == "complete":
            resultado = json.loads(crudo)
            break
        if evento == "error":
            err = crudo
            break
        # progreso: una linea por actualizacion, recortada
        print(f"    .. {int(time.time()-t2):4d}s {crudo[:150]}", flush=True)

print(f"[3] generacion  {time.time()-t2:6.1f}s", flush=True)
if err is not None:
    print("ERROR del Space:", err)
    raise SystemExit(1)

# --- 4. bajar el video ----------------------------------------------------
def buscar_video(x):
    if isinstance(x, dict):
        if isinstance(x.get("video"), dict):
            return buscar_video(x["video"])
        if x.get("path") or x.get("url"):
            return x
        for v in x.values():
            r = buscar_video(v)
            if r:
                return r
    if isinstance(x, list):
        for v in x:
            r = buscar_video(v)
            if r:
                return r
    return None


v = buscar_video(resultado)
if not v:
    print("no encontre video en:", json.dumps(resultado)[:600])
    raise SystemExit(1)
url = v.get("url") or f"https://{host}.hf.space/gradio_api/file={v['path']}"
destino = os.path.join(SALIDA, f"salida-{host}.mp4")
t3 = time.time()
with pedir(url, timeout=600) as r, open(destino, "wb") as f:
    f.write(r.read())
print(f"[4] descarga    {time.time()-t3:6.1f}s  {os.path.getsize(destino)} bytes")
print(f"TOTAL {time.time()-t0:.1f}s  -> {destino}")
