# DevPulse

Application de suivi du temps sur Windows : **API FastAPI** (tracker fenêtre active + inactivité clavier/souris, SQLite) et **interface web** HTML/CSS/JS (thème cyberpunk).

## Prérequis

- Windows (le tracker repose sur les API Win32)
- Python 3.11+ recommandé

## Installation

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

## Lancer l’API (backend)

Depuis le dossier `backend/` :

```powershell
.\run.bat
```

Ou :

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8765 --reload
```

- API : `http://127.0.0.1:8765`
- Swagger : `http://127.0.0.1:8765/docs`

La base SQLite est créée sous `backend/data/devpulse.db`.

### Configuration

| Variable | Description |
|----------|-------------|
| `DEVPULSE_IDLE_SECONDS` | Seuil d’inactivité avant classement **idle** (défaut **90**, entre **30** et **3600**). |

## Lancer le tableau de bord (frontend)

Le frontend est statique (pas de build). Ouvrez `frontend/index.html` dans le navigateur **ou** servez le dossier :

```powershell
cd frontend
python -m http.server 5500
```

Puis : `http://127.0.0.1:5500`

Le script utilise par défaut `http://127.0.0.1:8765` pour l’API. Pour une autre URL :

```html
<script>window.DEVPULSE_API = "http://localhost:8765";</script>
```

Les KPI et l’historique sync viennent du backend lorsqu’il est joignable. Le minuteur « Sprint », les modèles et les préférences restent dans le **navigateur** (`localStorage`).

## Arborescence

```
backend/
  main.py                 # Point d’entrée Uvicorn
  requirements.txt
  run.bat
  devpulse/
    api/                  # FastAPI (routers)
    database/             # SQLite (agrégats + sessions)
    models/               # Extension future (types partagés)
    services/             # Logique métier (tableau de bord)
    tracker/              # Boucle Windows + classification apps
    config.py
  data/                   # devpulse.db (généré, ignoré par git)

frontend/
  index.html
  styles/main.css
  scripts/app.js
  assets/images/
  views/                  # Réservé aux futurs fragments HTML
  components/             # Réservé aux futurs modules JS
```

## Structure des routes API

Les préfixes sont inchangés pour le client : `/api/health`, `/api/live`, `/api/dashboard`, `/api/stats/*`, `/api/history/sessions`, etc.

Si un dossier vide `stitch_nexus_time_dashboard` apparaît encore à la racine (après migration), supprimez-le manuellement dans l’explorateur lorsqu’aucun programme ne l’utilise.
