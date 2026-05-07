# Arrêter DevPulse (Windows)

## Méthode recommandée

Fermez les deux fenêtres de terminal ouvertes par le lanceur :

1. **DevPulse API [8765]** (backend FastAPI / Uvicorn)  
2. **DevPulse Frontend [5500]** (serveur HTTP Python sur le dossier `frontend/`)

La fermeture de la fenêtre arrête le processus associé.

---

## Si les fenêtres ont été minimisées ou perdues

**Option A — Gestionnaire des tâches**  
`Ctrl+Shift+Échap` → onglet **Processus** → terminer les instances **Python** qui correspondent aux ports (voir Option B pour identifier).

**Option B — Lignes de commande (PowerShell administrateur non requis)**

Afficher ce qui écoute sur les ports :

```powershell
netstat -ano | findstr ":8765"
netstat -ano | findstr ":5500"
```

Notez le **PID** (dernière colonne), puis :

```powershell
taskkill /PID <numero_du_pid> /F
```

Répétez pour chaque PID concerné (backend et frontend).

---

## Relancer

Double-cliquez sur `launch_devpulse.bat` à la racine du projet.
