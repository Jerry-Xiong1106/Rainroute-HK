"""Prepare local Docker data and optionally seed an empty Node-RED with the Moodle flow."""
import argparse
import json
import os
from pathlib import Path
import secrets

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "runtime" / "node-red"

LAST_QUERY = """msg.payload = [{}, {sort: {updateTime: -1}}];
return msg;"""

LAST_TIME = """flow.set('lastUpdateTime', msg.payload?.updateTime || '');
return msg;"""

NEW_RECORD = """const rawTime = msg.payload?.updateTime;
const timestamp = typeof rawTime === 'string' ? Date.parse(rawTime) : NaN;
if (msg.statusCode !== 200 || !Number.isFinite(timestamp)) {
    node.warn('HKO response did not contain a valid update timestamp');
    return null;
}
const updateTime = new Date(timestamp).toISOString();
msg.needUpdate = updateTime > (flow.get('lastUpdateTime') || '');
msg.payload.updateTime = updateTime;
return msg;"""


def prepare_example(source):
    nodes = json.loads(source.read_text(encoding="utf-8"))
    if not isinstance(nodes, list):
        raise ValueError("Expected the Moodle HKO flow as a Node-RED export array.")
    replacements = {
        "Retrieve Last Record Query": LAST_QUERY,
        "Get Last updateTime": LAST_TIME,
        "New Record Available": NEW_RECORD,
    }
    configs = [node for node in nodes if node.get("type") == "mongodb3"]
    if len(configs) != 1:
        raise ValueError("Expected exactly one mongodb3 configuration in the HKO flow.")
    config = configs[0]
    # Remove any embedded credentials before preparing the local flow.
    for field in ("credentials", "user", "username", "password"):
        config.pop(field, None)
    config["uri"] = "$" + "{HKO_MONGODB_URI}"
    for name, code in replacements.items():
        matches = [node for node in nodes
                   if node.get("type") == "function" and node.get("name") == name]
        if len(matches) != 1:
            raise ValueError(f"Expected one HKO function named {name!r}.")
        matches[0]["func"] = code
    http = next(node for node in nodes if node.get("type") == "http request")
    json_node_id = http["wires"][0][0]
    json_node = next(node for node in nodes if node["id"] == json_node_id)
    if json_node["type"] != "json":
        raise ValueError("Expected the HKO request to feed its JSON parser.")
    # The HTTP node parses JSON itself, so connection errors do not pass
    # through a separate JSON parser before the status check.
    http["ret"] = "obj"
    http["wires"] = json_node["wires"]
    nodes.remove(json_node)
    return json.dumps(nodes, ensure_ascii=False, indent=2) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hko-flow", type=Path, help="Original HKO.Flow.json from Moodle")
    args = parser.parse_args()

    target = DATA / "flows.json"
    example = None
    if args.hko_flow:
        if target.exists():
            parser.error("runtime/node-red/flows.json already exists. Keep it and use editor Import if needed.")
        try:
            example = prepare_example(args.hko_flow)
        except (OSError, ValueError) as error:
            parser.error(str(error))

    DATA.mkdir(parents=True, exist_ok=True)
    (ROOT / "runtime" / "mongo").mkdir(parents=True, exist_ok=True)

    env = ROOT / ".env"
    if not env.exists():
        # Docker Desktop mounts Windows directories into a Linux container.
        # Windows does not expose POSIX user IDs, so use the image default.
        uid = os.getuid() if hasattr(os, "getuid") else 1000
        gid = os.getgid() if hasattr(os, "getgid") else 1000
        fd = os.open(env, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            for name in ("MONGO_ROOT_PASSWORD", "HKO_MONGO_PASSWORD"):
                handle.write(f"{name}={secrets.token_hex(24)}\n")
            handle.write(f"LOCAL_UID={uid}\nLOCAL_GID={gid}\nNODE_RED_PORT=1880\n")
    if example is not None:
        with target.open("x", encoding="utf-8") as handle:
            handle.write(example)
        print("Prepared local Moodle HKO flow at runtime/node-red/flows.json.")
    print("Local Docker directories and .env are ready.")


if __name__ == "__main__":
    main()
