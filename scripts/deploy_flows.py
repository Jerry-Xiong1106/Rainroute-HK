"""Deploy RainRoute tabs to a local Node-RED, preserving other flows."""
import argparse
import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
TRACKED = ("weather.json", "traffic.json", "data-access.json")
ANALYSIS_TAB = ("analysis.json",)
DASHBOARD_TAB = ("dashboard.json",)


def request(url, value=None):
    body = None if value is None else json.dumps(value).encode("utf-8")
    req = Request(url, data=body, headers={
        "Content-Type": "application/json",
        "Node-RED-API-Version": "v2",
        "Node-RED-Deployment-Type": "flows",
    })
    with urlopen(req, timeout=25) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:1880")
    parts = parser.add_mutually_exclusive_group()
    parts.add_argument("--include-analysis", action="store_true", help="Also deploy the analysis tab")
    parts.add_argument("--include-b", action="store_true", help="Also deploy analysis and dashboard tabs")
    args = parser.parse_args()
    target = urlsplit(args.url)
    if target.scheme != "http" or target.hostname not in {"localhost", "127.0.0.1", "::1"} or target.path not in {"", "/"}:
        parser.error("Use a local Node-RED editor URL such as http://127.0.0.1:1880.")
    endpoint = args.url.rstrip("/") + "/flows"
    try:
        files = TRACKED
        if args.include_analysis or args.include_b:
            files += ANALYSIS_TAB
        if args.include_b:
            files += DASHBOARD_TAB
        wanted = [node for path in files
                  for node in json.loads((ROOT / "flows" / path).read_text(encoding="utf-8"))]
        by_id = {node["id"]: node for node in wanted}
        assert len(by_id) == len(wanted), "Duplicate IDs in project flow exports."
        current = request(endpoint)
        preserved = []
        for node in current["flows"]:
            replacement = by_id.get(node["id"])
            if replacement is None:
                preserved.append(node)
            elif any(node.get(key) != replacement.get(key) for key in ("type", "z")):
                raise ValueError(f"Project ID {node['id']} collides with an existing node.")
        merged = preserved + wanted
        if merged == current["flows"]:
            print("Project flows already deployed.")
            return
        result = request(endpoint, {"rev": current["rev"], "flows": merged})
        print(f"Deployed {len(wanted)} project nodes. Kept {len(preserved)} other nodes. Revision {result['rev']}.")
    except HTTPError as error:
        parser.exit(1, f"Node-RED rejected deployment (HTTP {error.code}). Check the editor; retry if the revision changed.\n")
    except (OSError, URLError, ValueError, KeyError) as error:
        parser.exit(1, f"Flow deployment failed: {error}\n")


if __name__ == "__main__":
    main()
