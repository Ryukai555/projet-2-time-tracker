# DevPulse

DevPulse est une application **Windows** composée d’une **API FastAPI** (suivi de la fenêtre active, inactivité clavier/souris, persistance SQLite) et d’un **tableau de bord web** en HTML/CSS/JS vanilla (interface cyberpunk). Elle classe le temps passé en **Code**, **Web**, **Communication**, **Autre** et **Inactivité**, puis agrège les métriques pour le dashboard.

---

## Prérequis

| Élément | Détail |
|--------|--------|
| OS | **Windows** (API Win32 + classification par processus et titre de fenêtre) |
| Python | **3.11+** recommandé |
| Navigateur | Moderne (Chrome, Edge, Firefox) |

---

## Installation (une fois)

Ouvrir PowerShell dans le dossier du dépôt :

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

Les dépendances incluent FastAPI, Uvicorn, psutil, et **httpx** (utilisé par les tests smoke et `TestClient`).

---

## Lancement rapide (Windows, double-clic)

À la racine du dépôt : **`launch_devpulse.bat`**

1. Ouvre le **backend** dans une nouvelle fenêtre (Uvicorn sur le port **8765**).  
2. Ouvre le **frontend** dans une autre fenêtre (`python -m http.server` sur **5500**).  
3. Attend **4 secondes**, puis ouvre le navigateur sur **`http://127.0.0.1:5500`**.  
4. La fenêtre du lanceur affiche un résumé puis attend une touche (`pause`) — les deux fenêtres API / Frontend **restent ouvertes** pour les logs.

Arrêt : fermer les fenêtres « DevPulse API » et « DevPulse Frontend », ou suivre **`stop_devpulse.md`**.

---

## Lancement en production (deux terminaux)

### Terminal 1 — API backend

```powershell
cd backend
.\.venv\Scripts\activate
.\run.bat
```

Équivalent explicite :

```powershell
cd backend
.\.venv\Scripts\activate
python -m uvicorn main:app --host 127.0.0.1 --port 8765 --reload
```

- **API** : `http://127.0.0.1:8765`  
- **Swagger** : `http://127.0.0.1:8765/docs`  
- **Base SQLite** : `backend/data/devpulse.db` (créée automatiquement, ignorée par Git si configuré)

### Terminal 2 — Frontend statique

```powershell
cd frontend
python -m http.server 5500
```

Puis ouvrir dans le navigateur : **`http://127.0.0.1:5500`**

> **Important** : servir le dossier `frontend/` (chemins relatifs `styles/`, `scripts/`, `assets/`). Ouvrir seulement `index.html` en fichier local peut faire échouer le chargement des ressources selon le navigateur.

### Variable d’API personnalisée

Par défaut, le script pointe sur `http://127.0.0.1:8765`. Pour changer l’URL, ajuster dans `frontend/index.html` :

```html
<script>
  window.DEVPULSE_API = "http://127.0.0.1:8765";
</script>
```

---

## Configuration

| Variable d’environnement | Description |
|--------------------------|-------------|
| `DEVPULSE_IDLE_SECONDS` | Seuil sans frappe/souris avant classification **idle** (défaut **90**, borné entre **30** et **3600**). |

Exemple PowerShell avant `run.bat` :

```powershell
$env:DEVPULSE_IDLE_SECONDS = "120"
```

---

## Contrôle qualité (QA) automatisé

Un script vérifie les **imports**, une **écriture/lecture SQLite** (sessions avec champ `detail`), les **réponses JSON** des routes principales, et la **cohérence de la classification** Code/Web/Communication.

Depuis le dossier **`backend/`** (avec l’environnement virtuel activé et `httpx` installé) :

```powershell
cd backend
.\.venv\Scripts\activate
python scripts/qa_smoke.py
```

Sortie attendue sur stderr : `qa_smoke_ok`.

### Points contrôlés manuellement (recommandé)

| Contrôle | Méthode |
|----------|---------|
| Imports Python | `python -c "from main import app"` dans `backend/` |
| Console navigateur | F12 → Console : pas d’erreur au chargement de `http://127.0.0.1:5500` ; si l’API est arrêtée, le bandeau « Backend hors ligne » est normal |
| Rafraîchissement dashboard | Le client appelle `GET /api/dashboard` **toutes les 2,5 s** (`setInterval` dans `frontend/scripts/app.js`) |
| Tracking SQLite | Données dans `day_totals` et `focus_sessions` ; segments créés quand la fenêtre ou la catégorie change |
| Catégories | Temps crédité dans `today.by_category` (clés `code`, `web`, `communication`, `other`, `idle`) |

---

## API — aperçu des routes

| Méthode | Chemin | Rôle |
|---------|--------|------|
| GET | `/api/health` | Santé du service |
| GET | `/api/live` | Instantané tracker (processus, catégorie, titre, idle) |
| GET | `/api/dashboard` | Bundle pour le tableau de bord |
| GET | `/api/stats/total` | Secondes productives cumulées |
| GET | `/api/stats/daily` | Totaux par jour |
| GET | `/api/stats/weekly` | Série hebdomadaire |
| GET | `/api/stats/insights` | Créneaux d’analyse |
| GET | `/api/history/sessions` | Dernières sessions |
| DELETE | `/api/sessions/{id}` | Supprime une session |
| GET | `/api/export/json` | Export JSON |

---

## Comportement métier (résumé)

- **Idle** : `GetLastInputInfo` (Windows) — délai depuis la dernière entrée clavier ou souris comparé à `DEVPULSE_IDLE_SECONDS`.
- **Code / Web / Communication** : nom d’exécutable + pour les navigateurs, **titre de fenêtre** (ex. Gmail dans Chrome → Communication).
- **Persistance** : la boucle du tracker incrémente `day_totals` chaque seconde ; les **sessions** enregistrent les segments entre changements de contexte.

Les données **minuteur Sprint**, modèles et préférences UI restent dans le **localStorage** du navigateur.

---

## Arborescence du dépôt

```
projet-2-time-tracker/
├── .gitignore
├── README.md
├── launch_devpulse.bat         # Double-clic : backend + frontend + navigateur
├── stop_devpulse.md            # Comment arrêter les serveurs
├── backend/
│   ├── main.py                 # Point d’entrée Uvicorn
│   ├── requirements.txt
│   ├── run.bat
│   ├── launch_backend.bat      # Utilisé par launch_devpulse.bat
│   ├── scripts/
│   │   └── qa_smoke.py         # Smoke QA (à lancer depuis backend/)
│   ├── data/                   # devpulse.db (généré)
│   └── devpulse/
│       ├── config.py
│       ├── api/
│       │   ├── app.py
│       │   └── routers/        # health, stats, sessions, dashboard
│       ├── database/
│       │   └── storage.py
│       ├── models/
│       ├── services/
│       │   └── dashboard.py
│       └── tracker/
│           ├── activity_tracker.py
│           └── categories.py
└── frontend/
    ├── launch_frontend.bat     # Utilisé par launch_devpulse.bat
    ├── index.html
    ├── scripts/
    │   └── app.js
    ├── styles/
    │   └── main.css
    ├── assets/
    │   └── images/
    │       └── bolt.svg
    ├── views/                  # (.gitkeep — extension future)
    └── components/             # (.gitkeep — extension future)
```

---

## Dépannage

| Problème | Piste |
|----------|--------|
| Dashboard vide / « Backend hors ligne » | Vérifier que l’API tourne sur le port **8765** et qu’aucun pare-feu ne bloque `127.0.0.1`. |
| Pas de suivi d’activité | Le tracker est prévu pour **Windows** ; lancer l’API sur cette machine. |
| Erreurs CORS | En développement, CORS est ouvert sur `*` dans l’API. |
| Import `devpulse` introuvable | Lancer les commandes Python depuis le dossier **`backend/`** ou ajuster `PYTHONPATH`. |

---

## Licence et usage pédagogique

Projet pensé pour l’apprentissage (architecture en couches, FastAPI, SQLite, JS vanilla). Adapter les listes d’exécutables et les motifs de titre dans `devpulse/tracker/categories.py` selon vos besoins.
