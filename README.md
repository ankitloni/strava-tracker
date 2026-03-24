# HYROX.io — Athlete Dashboard

A personal training dashboard built in React with 4 tabs:

- **Dashboard** — KPIs, charts, HR zones, pace trend, activity log with **30-min Strava caching**
- **Weekly Plan** — Fully editable HYROX timetable with gym exercise logger and **archiving/persistence**
- **Race & HYROX** — 5K/10K/Half Marathon predictions + HYROX station projections
- **Nutrition** — Calorie & macro tracker with **Gemini AI Natural Language Logging**, food database, and **localStorage persistence**

---

## 🚀 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) v16 or higher (comes with npm)

### Install & Run

```bash
# 1. Navigate into the project folder
cd hyrox-dashboard

# 2. Install dependencies (only needed once)
npm install

# 3. Start the local dev server
npm start
```

The app will open automatically at **http://localhost:3000**

---

## 📁 Project Structure

```
hyrox-dashboard/
├── public/
│   └── index.html
├── src/
│   ├── App.js                  ← Nav shell + tab routing
│   ├── index.js                ← React entry point
│   ├── styles/
│   │   ├── global.css          ← Base styles + animations
│   │   └── theme.js            ← Colour tokens
│   ├── data/
│   │   ├── activities.js       ← Mock Strava activity data
│   │   ├── timetable.js        ← Your HYROX weekly plan
│   │   └── foods.js            ← Food database + targets
│   └── components/
│       ├── UI.js               ← Shared components (StatCard, Tag, etc.)
│       ├── Dashboard.js        ← Tab 1
│       ├── Timetable.js        ← Tab 2
│       ├── RacePredictor.js    ← Tab 3
│       └── CalorieTracker.js   ← Tab 4
└── package.json
```

---

## ✏️ Customising Your Data

| What to change | File |
|---|---|
| Body weight / calorie targets | `src/data/foods.js` — edit `BODY_WEIGHT_KG`, `TDEE` |
| Weekly timetable exercises | `src/data/timetable.js` — edit `DEFAULT_WEEK` array |
| Activity history | `src/data/activities.js` |
| Food database | `src/data/foods.js` — add objects to `FOOD_DB` array |
| Race predictor base pace | `src/components/RacePredictor.js` — edit `BASE_PACE_SEC` |

---

## 🔮 Next Steps (when ready)
- Add monthly calendar view
- Add personal records tracker
- Implement more advanced macro-cycling logic
- Add mobile-optimized viewports
