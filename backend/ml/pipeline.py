"""Synthetic demo ML only. No real Mars engineering outcomes are represented."""
from pathlib import Path
import numpy as np
import joblib
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import KFold, cross_val_score, train_test_split
from sklearn.metrics import mean_absolute_error, r2_score

MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "demo_resilience.joblib"
FEATURES = ["crew", "panels", "shielding_m", "storm_intensity", "battery_kwh"]

def _synthetic(samples: int, seed: int = 17):
    rng = np.random.default_rng(seed)
    crew = rng.integers(4, 41, samples)
    panels = rng.integers(2, 17, samples)
    shield = rng.uniform(.5, 4, samples)
    storm = rng.uniform(0, 1, samples)
    battery = rng.uniform(20, 500, samples)
    generation = panels * 3.2 * np.maximum(.12, 1 - storm * .88)
    load = crew * 1.1 + 4
    energy_margin = generation - load
    dose = (.7 + 1.8 * storm * 6) * np.exp(-.55 * shield)
    target = np.clip(75 + np.minimum(0, energy_margin) * 1.2 - np.maximum(0, dose - 2) * 8 + np.minimum(10, battery / 50), 0, 100)
    X = np.column_stack([crew, panels, shield, storm, battery])
    return X, target

def train_demo(samples: int = 1500) -> dict:
    X, y = _synthetic(samples)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=.2, random_state=17)
    model = RandomForestRegressor(n_estimators=140, min_samples_leaf=2, random_state=17, n_jobs=-1)
    model.fit(X_train, y_train)
    cv = cross_val_score(model, X_train, y_train, cv=KFold(5, shuffle=True, random_state=17), scoring="neg_mean_absolute_error")
    pred = model.predict(X_test)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "features": FEATURES, "label": "synthetic heuristic target"}, MODEL_PATH)
    return {"samples": samples, "train_count": len(X_train), "test_count": len(X_test), "mae_test": round(float(mean_absolute_error(y_test, pred)), 3), "r2_test": round(float(r2_score(y_test, pred)), 3), "cv_mae_mean": round(float(-cv.mean()), 3), "cv_mae_std": round(float(cv.std()), 3), "feature_importance": dict(zip(FEATURES, map(float, model.feature_importances_))), "training_data": "synthetic scenarios generated from assumptions in this code; not Mars measurements", "interpretation": "Metrics measure reproduction of the synthetic formula only; they do not validate mission outcomes."}

def predict_demo(features: dict) -> dict:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(MODEL_PATH)
    payload = joblib.load(MODEL_PATH)
    vector = np.array([[features[key] for key in payload["features"]]], dtype=float)
    return {"synthetic_target_prediction": round(float(payload["model"].predict(vector)[0]), 2), "status": "prediction from synthetic-demo-trained model; not a survival probability or validated engineering result"}
