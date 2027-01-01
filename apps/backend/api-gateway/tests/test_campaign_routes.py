import json
import re
import unittest

import yaml

from test_support import GATEWAY
from pat_policy import PAT_ROUTE_GRANTS, PAT_EMPTY_DOCUMENT_GRANTS


CAMPAIGN_SERVICE = GATEWAY.parent / "campaign-service"
HTTP_ATTRIBUTE = re.compile(r"\[Http(Get|Post|Put|Delete|Patch|Head|Options)(?:\s*\((.*?)\))?\]", re.DOTALL)
ROUTE_ATTRIBUTE = re.compile(r'\[Route\s*\(\s*"([^"]*)"\s*\)\]')
QUOTED_VALUE = re.compile(r'"([^"]*)"')
PLACEHOLDER_CONSTRAINT = re.compile(r":(?:int|guid)\b")


def controller_endpoints():
    endpoints = set()
    controller_files = []
    for source_root in (
        CAMPAIGN_SERVICE / "Source" / "Http",
        CAMPAIGN_SERVICE / "Source" / "Campaign.Api" / "Http",
    ):
        source_files = sorted(source_root.glob("*Controller.cs"))
        if not source_files:
            raise AssertionError(f"no campaign-service controller files found in {source_root}")
        controller_files.extend(source_files)
    for file_path in controller_files:
        source = file_path.read_text()
        routes = ROUTE_ATTRIBUTE.findall(source)
        if len(routes) != 1:
            raise AssertionError(f"{file_path} must contain exactly one supported [Route(\"...\")] attribute")
        attributes = list(HTTP_ATTRIBUTE.finditer(source))
        if not attributes:
            raise AssertionError(f"{file_path} contains no supported HTTP action attributes")
        unsupported = re.search(r"\[Http[A-Za-z]+\b", source)
        if unsupported and len(re.findall(r"\[Http[A-Za-z]+\b", source)) != len(attributes):
            raise AssertionError(f"{file_path} contains an unsupported HTTP attribute format")
        for attribute in attributes:
            method = attribute.group(1).upper()
            argument = attribute.group(2) or ""
            if argument and not argument.lstrip().startswith('"'):
                raise AssertionError(f"{file_path} contains an unsupported [Http{method.title()}(...)] argument format")
            values = QUOTED_VALUE.findall(argument)
            suffix = values[0] if values else ""
            path = suffix if suffix.startswith("/") else "/".join(
                part.strip("/") for part in (routes[0], suffix) if part.strip("/")
            )
            path = "/" + PLACEHOLDER_CONSTRAINT.sub("", path.lstrip("/"))
            path = path.replace("/bestiary/{creatureId}/", "/bestiary/{id}/")
            pattern = "{kind:regex(^(items|skills)$)}"
            paths = [path.replace(pattern, kind) for kind in ("items", "skills")] if pattern in path else [path]
            pattern = "{area:regex(^(world|system)$)}"
            paths = [expanded.replace(pattern, area) for expanded in paths for area in ("world", "system")] if pattern in path else paths
            for expanded_path in paths:
                endpoint = (method, expanded_path)
                if endpoint in endpoints:
                    raise AssertionError(f"duplicate campaign-service endpoint {method} {expanded_path} in {file_path}")
                endpoints.add(endpoint)
    if not endpoints:
        raise AssertionError("no campaign-service controller endpoints were discovered")
    return endpoints


class CampaignRouteTests(unittest.TestCase):
    def test_creation_status_routes_are_absent(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        removed = (
            "/api/campaigns/{campaignId}/characters/creation/{requestId}",
            "/api/campaigns/{campaignId}/catalog/items/creation/{requestId}",
            "/api/campaigns/{campaignId}/catalog/skills/creation/{requestId}",
            "/api/campaigns/{campaignId}/world/{kind}/creation/{requestId}",
            "/api/campaigns/{campaignId}/system/materials/rules/creation/{requestId}",
            "/api/campaigns/{campaignId}/world/materials/creation/{requestId}",
            "/api/campaigns/{campaignId}/system/materials/creation/{requestId}",
            "/api/campaigns/{campaignId}/system/formulas/creation/{requestId}",
            "/api/campaigns/{campaignId}/system/views/creation/{requestId}",
        )
        for path in removed:
            with self.subTest(path=path):
                self.assertNotIn(path, routes)
                self.assertNotIn(("GET", path), PAT_ROUTE_GRANTS)

        campaign_creation = "/api/campaigns/creation/{requestId}"
        self.assertNotIn(campaign_creation, routes)
        self.assertNotIn(("GET", campaign_creation), PAT_ROUTE_GRANTS)

        create_routes = {
            "/api/campaigns/{campaignId}/characters": ("characters.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/catalog/items": ("catalog.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/catalog/skills": ("catalog.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/world/materials": ("world.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/system/materials": ("system.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/system/formulas": ("system.create", ["GET", "POST"]),
            "/api/campaigns/{campaignId}/system/views": ("system.create", ["GET", "POST"]),
        }
        for path, (grant, methods) in create_routes.items():
            with self.subTest(path=path):
                self.assertEqual(methods, routes[path]["methods"])
                self.assertEqual({grant}, PAT_ROUTE_GRANTS[("POST", path)])

        for scope in ("items", "skills"):
            path = f"/api/campaigns/{{campaignId}}/characters/{{characterId}}/{scope}/additions/{{requestId}}"
            with self.subTest(path=path):
                self.assertNotIn(path, routes)
                self.assertNotIn(("GET", path), PAT_ROUTE_GRANTS)

    def test_character_content_route_has_explicit_methods_and_verified_subject_hooks(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        path = "/api/campaigns/{campaignId}/characters/{characterId}/content"
        route = next(route for route in config["routes"] if isinstance(route, dict) and route.get("path") == path)

        self.assertEqual(["GET", "PUT"], route["methods"])
        self.assertEqual(path, route["proxy"]["path"])
        self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
        self.assertEqual("campaign_upstream", route["pre_request_handler"])
        self.assertEqual("campaign_response", route["response_handler"])
        self.assertEqual("required", route["auth"])
        for key in ("params", "query", "body", "access"):
            self.assertNotIn(key, route)
            self.assertNotIn(key, route["proxy"])
        self.assertEqual({"characters.read"}, PAT_ROUTE_GRANTS[("GET", path)])
        self.assertEqual({"characters.update"}, PAT_ROUTE_GRANTS[("PUT", path)])
        self.assertEqual("characters.delete", PAT_EMPTY_DOCUMENT_GRANTS[("PUT", path)])

    def test_skill_activation_command_route_uses_verified_subject_proxy_and_update_grant(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        path = "/api/campaigns/{campaignId}/characters/{characterId}/commands"
        route = next(route for route in config["routes"] if isinstance(route, dict) and route.get("path") == path)

        self.assertEqual(["POST"], route["methods"])
        self.assertEqual("campaign", route["proxy"]["service"])
        self.assertEqual(path, route["proxy"]["path"])
        self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
        self.assertEqual("campaign_upstream", route["pre_request_handler"])
        self.assertEqual("campaign_response", route["response_handler"])
        self.assertEqual("required", route["auth"])
        for key in ("params", "query", "body", "access"):
            self.assertNotIn(key, route)
            self.assertNotIn(key, route["proxy"])
        self.assertEqual({"characters.update"}, PAT_ROUTE_GRANTS[("POST", path)])

    def test_world_material_list_and_create_use_existing_subject_scoped_proxy(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        for area in ("world", "system"):
            path = f"/api/campaigns/{{campaignId}}/{area}/materials"
            route = routes[path]
            self.assertEqual(["GET", "POST"], route["methods"])
            self.assertEqual({f"{area}.read"}, PAT_ROUTE_GRANTS[("GET", path)])
            self.assertEqual({f"{area}.create"}, PAT_ROUTE_GRANTS[("POST", path)])
            self.assertEqual("campaign", route["proxy"]["service"])
            self.assertEqual(path, route["proxy"]["path"])
            self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
            self.assertEqual("campaign_upstream", route["pre_request_handler"])
            self.assertEqual("campaign_response", route["response_handler"])
            self.assertEqual("required", route["auth"])
            for key in ("params", "query", "body", "access"):
                self.assertNotIn(key, route)
                self.assertNotIn(key, route["proxy"])

    def test_material_routes_support_exact_methods_and_grants_without_rewrites(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        route_order = [route["path"] for route in config["routes"] if isinstance(route, dict)]
        for area in ("world", "system"):
            base = f"/api/campaigns/{{campaignId}}/{area}/materials"
            self.assertLess(route_order.index(base + "/settings"), route_order.index(base + "/{materialId}"))
            for suffix, methods in (
                ("/settings", ["GET", "PUT", "PATCH"]),
                ("/{materialId}", ["GET", "PUT", "PATCH", "DELETE"]),
                ("/{materialId}/content", ["GET", "PUT"]),
                ("/{materialId}/secrets", ["GET", "PUT"]),
            ):
                path = base + suffix
                route = routes[path]
                self.assertEqual(methods, route["methods"])
                grants = {
                    "GET": {f"{area}.read"},
                    "PUT": {f"{area}.update"},
                    "PATCH": {f"{area}.update"},
                    "DELETE": {f"{area}.delete"},
                }
                if suffix.endswith("/content") or suffix.endswith("/secrets"):
                    grants = {"GET": {f"{area}.read"}, "PUT": {f"{area}.update"}}
                for method in methods:
                    self.assertEqual(grants[method], PAT_ROUTE_GRANTS[(method, path)])
                if suffix.endswith("/secrets"):
                    self.assertEqual(f"{area}.delete", PAT_EMPTY_DOCUMENT_GRANTS[("PUT", path)])
                self.assertEqual("campaign", route["proxy"]["service"])
                self.assertEqual(path, route["proxy"]["path"])
                self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
                self.assertEqual("campaign_upstream", route["pre_request_handler"])
                self.assertEqual("campaign_response", route["response_handler"])
                self.assertEqual("required", route["auth"])
                for key in ("params", "query", "body", "access"):
                    self.assertNotIn(key, route)
                    self.assertNotIn(key, route["proxy"])
        for prefix in (
            "/api/campaigns/{campaignId}/world/{kind}",
            "/api/campaigns/{campaignId}/system/materials/rules",
        ):
            self.assertFalse(any(path == prefix or path.startswith(prefix + "/") for path in routes))
            self.assertFalse(any(
                path == prefix or path.startswith(prefix + "/")
                for _, path in PAT_ROUTE_GRANTS
            ))

    def test_separate_permissions_routes_are_absent_and_character_card_has_verified_proxy(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        self.assertNotIn("/api/campaigns/{campaignId}/permissions", routes)
        self.assertNotIn("/api/campaigns/{campaignId}/characters/{characterId}/permissions", routes)
        path = "/api/campaigns/{campaignId}/characters/{characterId}"
        route = routes[path]
        self.assertEqual(["GET", "PUT", "PATCH", "DELETE"], route["methods"])
        self.assertEqual(path, route["proxy"]["path"])
        self.assertEqual("{state.x_subject}", route["proxy"]["headers"]["X-Subject"])
        self.assertEqual("campaign_upstream", route["pre_request_handler"])
        self.assertEqual("campaign_response", route["response_handler"])
        self.assertEqual("required", route["auth"])
        self.assertNotIn("params", route)
        self.assertNotIn("access", route)
        self.assertEqual({"characters.read"}, PAT_ROUTE_GRANTS[("GET", path)])
        self.assertEqual({"characters.update"}, PAT_ROUTE_GRANTS[("PATCH", path)])

        settings_path = "/api/campaigns/{campaignId}/characters/settings"
        settings_route = routes[settings_path]
        self.assertEqual(["GET", "PUT", "PATCH"], settings_route["methods"])
        route_order = [item["path"] for item in config["routes"] if isinstance(item, dict)]
        self.assertLess(route_order.index(settings_path), route_order.index(path))
        self.assertEqual(settings_path, settings_route["proxy"]["path"])
        self.assertEqual("{state.x_subject}", settings_route["proxy"]["headers"]["X-Subject"])
        self.assertEqual("campaign_upstream", settings_route["pre_request_handler"])
        self.assertEqual("campaign_response", settings_route["response_handler"])
        self.assertEqual("required", settings_route["auth"])
        for method in settings_route["methods"]:
            self.assertNotIn((method, settings_path), PAT_ROUTE_GRANTS)

    def test_gateway_campaign_routes_match_all_controller_actions_across_source_areas(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        campaign_routes = [route for route in config["routes"] if isinstance(route, dict) and route.get("proxy", {}).get("service") == "campaign"]
        actual = []
        for route in campaign_routes:
            methods = route.get("methods")
            if not isinstance(methods, list):
                methods = list(methods or {})
            actual.extend((method.upper(), route["path"]) for method in methods)
            self.assertEqual(route["proxy"].get("path"), route["path"])
            self.assertEqual(route.get("auth"), "required")
            self.assertEqual(route.get("pre_request_handler"), "campaign_upstream")
            self.assertEqual(route.get("response_handler"), "campaign_response")
            self.assertEqual(route["proxy"].get("headers", {}).get("X-Subject"), "{state.x_subject}")
            self.assertNotIn("params", route)
            self.assertNotIn("skip_body", route["proxy"])
            self.assertNotIn("access", route)
            self.assertNotIn("response", route)
        self.assertEqual(len(actual), len(set(actual)), "duplicate Gateway campaign method/path pairs")
        self.assertEqual(set(actual), controller_endpoints())
        for _, path in actual:
            self.assertNotIn("*", path)
            self.assertNotRegex(path, r"\{[^}]+:[^}]+\}")
            self.assertFalse(path.startswith("/groups"))
            self.assertNotIn("/polices/", path)

    def test_singleton_template_metadata_and_data_routes_have_expected_methods(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        expected = {
            "/api/campaigns/{campaignId}/system/template",
            "/api/campaigns/{campaignId}/system/template/data",
        }
        singleton = {path: route for path, route in routes.items() if "/system/template" in path}
        self.assertEqual(expected, set(singleton))
        for path, methods in (
            ("/api/campaigns/{campaignId}/system/template", ["GET", "PUT", "PATCH"]),
            ("/api/campaigns/{campaignId}/system/template/data", ["PUT", "PATCH"]),
        ):
            route = singleton[path]
            self.assertEqual(methods, route["methods"])
            self.assertEqual(path, route["proxy"]["path"])
            self.assertEqual("{state.x_subject}", route["proxy"]["headers"]["X-Subject"])
            self.assertEqual("campaign_upstream", route["pre_request_handler"])
            self.assertEqual("campaign_response", route["response_handler"])
            self.assertEqual("required", route["auth"])
        self.assertNotIn("/api/campaigns/{campaignId}/templates", routes)
        self.assertNotIn("/api/campaigns/{campaignId}/template", routes)
        self.assertNotIn("/api/campaigns/{campaignId}/template/content", routes)
        self.assertNotIn("/api/campaigns/{campaignId}/template/virtual-fields", routes)
        self.assertFalse(any(re.search(r"/templates/\{[^}]+\}", path) for path in routes))

    def test_item_and_skill_catalog_routes_are_separate_exact_subject_scoped_proxies(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        expected_suffixes = {
            "": ["GET", "POST"],
            "/{entryId}": ["GET", "PUT", "DELETE"],
            "/{entryId}/content": ["GET", "PUT"],
            "/attributes": ["GET", "PUT"],
            "/groups": ["GET", "PUT"],
            "/groups/configuration": ["GET"],
            "/groups/{groupId}/entries": ["GET"],
        }
        for scope in ("items", "skills"):
            prefix = f"/api/campaigns/{{campaignId}}/catalog/{scope}"
            expected = {prefix + suffix: methods for suffix, methods in expected_suffixes.items()}
            actual = {path: route for path, route in routes.items() if path == prefix or path.startswith(prefix + "/")}
            self.assertEqual(set(expected), set(actual))
            for path, methods in expected.items():
                route = actual[path]
                self.assertEqual(methods, route["methods"])
                self.assertEqual(path, route["proxy"]["path"])
                self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
                self.assertEqual("campaign_upstream", route["pre_request_handler"])
                self.assertEqual("campaign_response", route["response_handler"])
                self.assertEqual("required", route["auth"])
                for key in ("params", "query", "body", "access"):
                    self.assertNotIn(key, route)
                    self.assertNotIn(key, route["proxy"])
        for path in (
            "/api/campaigns/{campaignId}/catalog",
            "/api/campaigns/{campaignId}/catalog/attributes",
            "/api/campaigns/{campaignId}/catalog/groups",
        ):
            self.assertNotIn(path, routes)

    def test_character_item_and_skill_routes_are_separate_with_item_quantity_only(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"] if isinstance(route, dict)}
        expected_common = {
            "": ["GET", "POST"],
            "/create": ["POST"],
            "/{entryId}": ["GET", "DELETE"],
            "/{entryId}/attributes": ["PUT"],
        }
        for scope in ("items", "skills"):
            prefix = f"/api/campaigns/{{campaignId}}/characters/{{characterId}}/{scope}"
            expected = {prefix + suffix: methods for suffix, methods in expected_common.items()}
            if scope == "items":
                expected[f"{prefix}/{{entryId}}/quantity"] = ["PUT"]
            actual = {path: route for path, route in routes.items() if path == prefix or path.startswith(prefix + "/")}
            self.assertEqual(set(expected), set(actual))
            for path, methods in expected.items():
                route = actual[path]
                self.assertEqual(methods, route["methods"])
                self.assertEqual(path, route["proxy"]["path"])
                self.assertEqual({"X-Subject": "{state.x_subject}"}, route["proxy"]["headers"])
                self.assertEqual("campaign_upstream", route["pre_request_handler"])
                self.assertEqual("campaign_response", route["response_handler"])
                self.assertEqual("required", route["auth"])
                for key in ("params", "query", "body", "access"):
                    self.assertNotIn(key, route)
                    self.assertNotIn(key, route["proxy"])
        self.assertNotIn("/api/campaigns/{campaignId}/characters/{characterId}/entries", routes)

    def test_app_configs_include_routes_without_game_systems(self):
        for filename in ("app.json", "app.test.json"):
            config = json.loads((GATEWAY / "configs" / filename).read_text())
            self.assertIn("routes.yaml", config["routes"]["files"])
            self.assertNotIn("game-systems.yaml", config["routes"]["files"])

    def test_existing_non_campaign_routes_keep_authentication_contract(self):
        config = yaml.safe_load((GATEWAY / "configs" / "routes.yaml").read_text())
        routes = {route["path"]: route for route in config["routes"]}
        self.assertEqual(routes["/get_api"].get("auth"), "none")
        self.assertEqual(routes["/whoami"].get("auth"), "required")
        for path in ("/auth/register", "/auth/check", "/auth/reset-password/confirm", "/auth/token", "/.well-known/jwks.json"):
            self.assertEqual(routes[path].get("handler"), "legacy_auth_unavailable")
            self.assertEqual(routes[path].get("auth"), "none")
        self.assertEqual(routes["/users"]["methods"]["POST"], {"handler": "user_create", "auth": "required"})
        self.assertEqual(routes["/users"]["methods"]["GET"]["auth"], "none")
        self.assertEqual(routes["/users/{user_id}"]["auth"], "required")
        self.assertEqual(routes["/users/{user_id}"]["methods"]["PATCH"]["access"], "self_only")
        self.assertEqual(routes["/users/{user_id}/settings"]["auth"], "required")
        self.assertTrue(all(method["access"] == "self_only" for method in routes["/users/{user_id}/settings"]["methods"].values()))


if __name__ == "__main__":
    unittest.main()
