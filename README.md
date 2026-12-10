# Incident Copilot

Live incident response console with root-cause summaries that cite the log lines behind every claim.

| Folder | What it is |
|---|---|
| [`incident-ui`](incident-ui) | Angular 22 console and homepage (standalone components, signals) |
| [`incident-service`](incident-service) | Spring Boot 3.5 incident service: REST, SSE stream, rule-based copilot |

## Run locally

Start the service, then the console. The console proxies `/api` to port 8090.

```powershell
cd incident-service
.\mvnw.cmd spring-boot:run
```

```powershell
cd incident-ui
npm install
npx ng serve --port 4400
```

Open http://localhost:4400. Alerts and logs in this build are simulated; see [`incident-service/README.md`](incident-service/README.md) for the API and the copilot rules.
