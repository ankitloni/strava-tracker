export const ACTIVITIES = [
  { id:1, name:'Sunday Long Run',              date:'2026-03-01', distance:21.0, duration:'1:54:12', pace:'5:26/km', avgHR:144, maxHR:158, elevation:112, type:'Long',     calories:1260, hrZones:[6,58,28,6,2]   },
  { id:2, name:'HYROX Compromised Intervals',  date:'2026-02-28', distance:6.4,  duration:'48:05',   pace:'7:31/km', avgHR:162, maxHR:181, elevation:22,  type:'HYROX',    calories:580,  hrZones:[0,5,18,44,33]  },
  { id:3, name:'Easy Z2 Run',                  date:'2026-02-27', distance:10.2, duration:'1:08:14', pace:'6:41/km', avgHR:141, maxHR:153, elevation:44,  type:'Easy',     calories:612,  hrZones:[8,62,24,5,1]   },
  { id:4, name:'Thursday Z3 Run',              date:'2026-02-26', distance:8.8,  duration:'46:30',   pace:'5:17/km', avgHR:156, maxHR:168, elevation:38,  type:'Tempo',    calories:528,  hrZones:[2,18,48,28,4]  },
  { id:5, name:'Easy Z2 Run',                  date:'2026-02-25', distance:9.4,  duration:'1:03:02', pace:'6:42/km', avgHR:139, maxHR:150, elevation:55,  type:'Easy',     calories:563,  hrZones:[10,65,20,4,1]  },
  { id:6, name:'Sunday Long Run',              date:'2026-02-22', distance:18.5, duration:'1:40:48', pace:'5:27/km', avgHR:142, maxHR:161, elevation:98,  type:'Long',     calories:1109, hrZones:[7,55,30,7,1]   },
  { id:7, name:'HYROX Compromised Intervals',  date:'2026-02-18', distance:5.8,  duration:'44:20',   pace:'7:38/km', avgHR:159, maxHR:179, elevation:15,  type:'HYROX',    calories:548,  hrZones:[0,6,20,42,32]  },
  { id:8, name:'Easy Z2 Run',                  date:'2026-02-17', distance:11.0, duration:'1:14:05', pace:'6:44/km', avgHR:140, maxHR:149, elevation:61,  type:'Easy',     calories:659,  hrZones:[9,64,22,4,1]   },
];

export const WEEKLY_KM = [
  { week:'Feb 5',  km:42, target:45 },
  { week:'Feb 12', km:47, target:48 },
  { week:'Feb 19', km:44, target:50 },
  { week:'Feb 26', km:52, target:52 },
  { week:'Mar 3',  km:34, target:55 },
];

export const HR_ZONES = [
  { name:'Z1 Recovery',  bpm:'115–134', value:12, color:'#3b82f6' },
  { name:'Z2 Aerobic',   bpm:'134–150', value:38, color:'#22d3a5' },
  { name:'Z3 Tempo',     bpm:'150–161', value:26, color:'#fbbf24' },
  { name:'Z4 Threshold', bpm:'163–173', value:18, color:'#f97316' },
  { name:'Z5 Max',       bpm:'173–182', value:6,  color:'#f43f5e' },
];

export const PACE_TREND = [
  { w:'Feb W1', easy:6.7,  tempo:5.4  },
  { w:'Feb W2', easy:6.6,  tempo:5.32 },
  { w:'Feb W3', easy:6.55, tempo:5.25 },
  { w:'Feb W4', easy:6.42, tempo:5.18 },
  { w:'Mar W1', easy:6.4,  tempo:5.1  },
];
