/* ============================================================================
   ENGINE (embedded) — Sidereal Lahiri Vedic calculations
   ============================================================================ */
const DEG = Math.PI / 180, RAD = 180 / Math.PI, J2000 = 2451545.0;
function normDeg(d){ d = d % 360; return d < 0 ? d + 360 : d; }

/* ---- Delta-T: the Sun/Moon/planet series are written in dynamical time (TT) but birth times are Universal Time (UT); TT = UT + deltaT (Espenak & Meeus).
   CLASSIC mode (default, EPH_DELTA_T = false): the series is read at the birth moment as typed. This is the calculation the app always used before
   27 Oct 2026 and it reproduces the user's reference Dasha dates to the minute (verified: 2007-11-11 02:23 IST Hyderabad, tests/classic_moon_test.js).
   PRECISE mode (EPH_DELTA_T = true): adds delta-T (about 66 s today), which puts the Moon about 35 arcsec further on (matches the Swiss Ephemeris) and
   moves Dasha dates by about 5 days. The ascendant / sidereal time stay in UT in both modes. ---- */
const EPH_DELTA_T = false;
function deltaTSeconds(jd){
  const y = 2000 + (jd - 2451545.0) / 365.25;
  let t, u;
  if (y < -500){ u = (y - 1820) / 100; return -20 + 32*u*u; }
  if (y < 500){ u = y / 100; return 10583.6 - 1014.41*u + 33.78311*u*u - 5.952053*u**3 - 0.1798452*u**4 + 0.022174192*u**5 + 0.0090316521*u**6; }
  if (y < 1600){ u = (y - 1000) / 100; return 1574.2 - 556.01*u + 71.23472*u*u + 0.319781*u**3 - 0.8503463*u**4 - 0.005050998*u**5 + 0.0083572073*u**6; }
  if (y < 1700){ t = y - 1600; return 120 - 0.9808*t - 0.01532*t*t + t**3/7129; }
  if (y < 1800){ t = y - 1700; return 8.83 + 0.1603*t - 0.0059285*t*t + 0.00013336*t**3 - t**4/1174000; }
  if (y < 1860){ t = y - 1800; return 13.72 - 0.332447*t + 0.0068612*t*t + 0.0041116*t**3 - 0.00037436*t**4 + 0.0000121272*t**5 - 0.0000001699*t**6 + 0.000000000875*t**7; }
  if (y < 1900){ t = y - 1860; return 7.62 + 0.5737*t - 0.251754*t*t + 0.01680668*t**3 - 0.0004473624*t**4 + t**5/233174; }
  if (y < 1920){ t = y - 1900; return -2.79 + 1.494119*t - 0.0598939*t*t + 0.0061966*t**3 - 0.000197*t**4; }
  if (y < 1941){ t = y - 1920; return 21.20 + 0.84493*t - 0.076100*t*t + 0.0020936*t**3; }
  if (y < 1961){ t = y - 1950; return 29.07 + 0.407*t - t*t/233 + t**3/2547; }
  if (y < 1986){ t = y - 1975; return 45.45 + 1.067*t - t*t/260 - t**3/718; }
  if (y < 2005){ t = y - 2000; return 63.86 + 0.3345*t - 0.060374*t*t + 0.0017275*t**3 + 0.000651814*t**4 + 0.00002373599*t**5; }
  if (y < 2050){ t = y - 2000; return 62.92 + 0.32217*t + 0.005589*t*t; }
  if (y < 2150){ u = (y - 1820) / 100; return -20 + 32*u*u - 0.5628*(2150 - y); }
  u = (y - 1820) / 100; return -20 + 32*u*u;
}
function jdTT(jd){ return EPH_DELTA_T ? jd + deltaTSeconds(jd) / 86400 : jd; }   // ephemeris time from a UT Julian Day

function toJulianDay(year, month, day, hour, minute, second){
  /* Meeus: dates before 15 Oct 1582 are in the Julian calendar (the one in use then); later dates are Gregorian.
     `year` is astronomical (1 BC = 0, 2 BC = -1). Valid from -4712. */
  let Y = year, M = month;
  if (M <= 2) { Y -= 1; M += 12; }
  const greg = year > 1582 || (year === 1582 && (month > 10 || (month === 10 && day >= 15)));
  let B = 0;
  if (greg) { const A = Math.floor(Y / 100); B = 2 - A + Math.floor(A / 4); }
  const dayFrac = day + (hour + minute/60 + second/3600) / 24;
  return Math.floor(365.25*(Y+4716)) + Math.floor(30.6001*(M+1)) + dayFrac + B - 1524.5;
}

/* Birth-date strings: "YYYY-MM-DD" for years 1..9999, and the ISO expanded form "-000499-03-14" for years before year 0
   (astronomical numbering: "0000" is 1 BC, "-000499" is 500 BC). Always use this instead of split("-"). */
function parseDob(str){
  const m = /^([+-]?\d{4,6})-(\d{2})-(\d{2})/.exec(String(str || '').trim());
  if (!m) return { y: NaN, m: NaN, d: NaN };
  return { y: parseInt(m[1], 10), m: parseInt(m[2], 10), d: parseInt(m[3], 10) };
}
function formatDobStr(y, m, d){
  const p2 = n => String(n).padStart(2, '0');
  return (y < 0 ? '-' + String(-y).padStart(6, '0') : String(y).padStart(4, '0')) + '-' + p2(m) + '-' + p2(d);
}
/* ΔT = TT − UT in seconds (Espenak and Meeus, NASA polynomials). The series for the Sun, Moon and planets are in
   Terrestrial Time, so for ancient dates (when ΔT is hours) the clock time must be moved by ΔT. */
function deltaT(year, month){
  const y = year + ((month || 6) - 0.5) / 12;
  let t, u;
  if (y < -500) { u = (y - 1820) / 100; return -20 + 32 * u * u; }
  if (y < 500) { u = y / 100; return 10583.6 - 1014.41*u + 33.78311*u*u - 5.952053*u**3 - 0.1798452*u**4 + 0.022174192*u**5 + 0.0090316521*u**6; }
  if (y < 1600) { u = (y - 1000) / 100; return 1574.2 - 556.01*u + 71.23472*u*u + 0.319781*u**3 - 0.8503463*u**4 - 0.005050998*u**5 + 0.0083572073*u**6; }
  if (y < 1700) { t = y - 1600; return 120 - 0.9808*t - 0.01532*t*t + t**3 / 7129; }
  if (y < 1800) { t = y - 1700; return 8.83 + 0.1603*t - 0.0059285*t*t + 0.00013336*t**3 - t**4 / 1174000; }
  if (y < 1860) { t = y - 1800; return 13.72 - 0.332447*t + 0.0068612*t*t + 0.0041116*t**3 - 0.00037436*t**4 + 0.0000121272*t**5 - 0.0000001699*t**6 + 0.000000000875*t**7; }
  if (y < 1900) { t = y - 1860; return 7.62 + 0.5737*t - 0.251754*t*t + 0.01680668*t**3 - 0.0004473624*t**4 + t**5 / 233174; }
  if (y < 1920) { t = y - 1900; return -2.79 + 1.494119*t - 0.0598939*t*t + 0.0061966*t**3 - 0.000197*t**4; }
  if (y < 1941) { t = y - 1920; return 21.20 + 0.84493*t - 0.076100*t*t + 0.0020936*t**3; }
  if (y < 1961) { t = y - 1950; return 29.07 + 0.407*t - t*t / 233 + t**3 / 2547; }
  if (y < 1986) { t = y - 1975; return 45.45 + 1.067*t - t*t / 260 - t**3 / 718; }
  if (y < 2005) { t = y - 2000; return 63.86 + 0.3345*t - 0.060374*t*t + 0.0017275*t**3 + 0.000651814*t**4 + 0.00002373599*t**5; }
  if (y < 2050) { t = y - 2000; return 62.92 + 0.32217*t + 0.005589*t*t; }
  if (y < 2150) { u = (y - 1820) / 100; return -20 + 32*u*u - 0.5628 * (2150 - y); }
  u = (y - 1820) / 100; return -20 + 32 * u * u;
}

/* Julian Day -> calendar parts (Julian calendar before 15 Oct 1582, Gregorian after), rounded to the second; no JS Date, so any year works. */
function jdToParts(jd){
  const secs = Math.round((jd + 0.5) * 86400), Z = Math.floor(secs / 86400), rem = secs - Z * 86400;
  let A = Z; if (Z >= 2299161){ const alpha = Math.floor((Z - 1867216.25) / 36524.25); A = Z + 1 + alpha - Math.floor(alpha / 4); }
  const B = A + 1524, C = Math.floor((B - 122.1) / 365.25), D = Math.floor(365.25 * C), E = Math.floor((B - D) / 30.6001);
  const day = B - D - Math.floor(30.6001 * E), month = E < 14 ? E - 1 : E - 13, year = month > 2 ? C - 4716 : C - 4715;
  return { y: year, m: month, d: day, h: Math.floor(rem / 3600), mi: Math.floor((rem % 3600) / 60), s: rem % 60 };
}

/* Ayanamsa choice: Lahiri (default), Raman, KP (Krishnamurti). Same precession as Lahiri, constant offset at J2000 (Swiss Ephemeris values: Lahiri 23.8570, Raman 22.4108, KP 23.7602). Kept for this browser tab only (sessionStorage 'vax_ayanamsa'). */
const AYAN_MODES = { lahiri:{ name:'Lahiri', off:0 }, raman:{ name:'Raman', off:-1.4462 }, kp:{ name:'KP (Krishnamurti)', off:-0.0968 } };
/* The choice lives only in this browser tab (sessionStorage). Any older permanent choice is erased, so a fresh visit is always Lahiri and Moon/Dasha are never shifted by a forgotten setting. */
try { localStorage.removeItem('vax_ayanamsa'); } catch(e){}
function ayanKey(){ try { const k = sessionStorage.getItem('vax_ayanamsa'); return AYAN_MODES[k] ? k : 'lahiri'; } catch(e){ return 'lahiri'; } }
function ayanName(){ return AYAN_MODES[ayanKey()].name; }
function lahiriAyanamsa(jd){
  const ayan1900 = 22 + 27/60 + 54.33/3600;
  const precessionRate = 50.2564 / 3600;
  const years = (jd - 2415020.0) / 365.25;
  let ayan = ayan1900 + precessionRate * years;
  const correction = 0.000139 * Math.sin((jd - 2415020.0) / 365.25 * 0.98565 * DEG);
  ayan += correction;
  return ayan + AYAN_MODES[ayanKey()].off;
}

function sunLongitude(jd){
  const T = (jdTT(jd) - J2000) / 36525.0;
  const L0 = normDeg(280.46646 + 36000.76983*T + 0.0003032*T*T);
  const M = normDeg(357.52911 + 35999.05029*T - 0.0001537*T*T);
  const Mrad = M*DEG;
  const C = (1.914602-0.004817*T-0.000014*T*T)*Math.sin(Mrad) + (0.019993-0.000101*T)*Math.sin(2*Mrad) + 0.000289*Math.sin(3*Mrad);
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136*T;
  const lambda = trueLong - 0.00569 - 0.00478*Math.sin(omega*DEG);
  return normDeg(lambda);
}

/* Moon longitude series (Meeus ch.47), built once. Rows: D, M, M', F, coefficient (1e-6 deg). */
const MOON_TERMS = new Float64Array([
  0,0,1,0,6288774,
  2,0,-1,0,1274027,
  2,0,0,0,658314,
  0,0,2,0,213618,
  0,1,0,0,-185116,
  0,0,0,2,-114332,
  2,0,-2,0,58793,
  2,-1,-1,0,57066,
  2,0,1,0,53322,
  2,-1,0,0,45758,
  0,1,-1,0,-40923,
  1,0,0,0,-34720,
  0,1,1,0,-30383,
  2,0,0,-2,15327,
  0,0,1,2,-12528,
  0,0,1,-2,10980,
  4,0,-1,0,10675,
  0,0,3,0,10034,
  4,0,-2,0,8548,
  2,1,-1,0,-7888,
  2,1,0,0,-6766,
  1,0,-1,0,-5163,
  1,1,0,0,4987,
  2,-1,1,0,4036,
  2,0,2,0,3994,
  4,0,0,0,3861,
  2,0,-3,0,3665,
  0,1,-2,0,-2689,
  2,0,-1,2,-2602,
  2,-1,-2,0,2390,
  1,0,1,0,-2348,
  2,-2,0,0,2236,
  0,1,2,0,-2120,
  0,2,0,0,-2069,
  2,-2,-1,0,2048,
  2,0,1,-2,-1773,
  2,0,0,2,-1595,
  4,-1,-1,0,1215,
  0,0,2,2,-1110,
  3,0,-1,0,-892,
  2,1,1,0,-810,
  4,-1,-2,0,759,
  0,2,-1,0,-713,
  2,2,-1,0,-700,
  2,1,-2,0,691,
  2,-1,0,-2,596,
  4,0,1,0,549,
  0,0,4,0,537,
  4,-1,0,0,520,
  1,0,-2,0,-487,
  2,1,0,-2,-399,
  0,0,2,-2,-381,
  1,1,1,0,351,
  3,0,-2,0,-340,
  4,0,-3,0,330,
  2,-1,2,0,327,
  0,2,1,0,-323,
  1,1,-1,0,299,
  2,0,3,0,294
]);

function moonLongitude(jd){
  const T = (jdTT(jd) - J2000) / 36525.0;
  const Lp = normDeg(218.3164477 + 481267.88123421*T - 0.0015786*T*T + T*T*T/538841 - T*T*T*T/65194000);
  const D = normDeg(297.8501921 + 445267.1114034*T - 0.0018819*T*T + T*T*T/545868 - T*T*T*T/113065000);
  const M = normDeg(357.5291092 + 35999.0502909*T - 0.0001536*T*T + T*T*T/24490000);
  const Mp = normDeg(134.9633964 + 477198.8675055*T + 0.0087414*T*T + T*T*T/69699 - T*T*T*T/14712000);
  const F = normDeg(93.2720950 + 483202.0175233*T - 0.0036539*T*T - T*T*T/3526000 + T*T*T*T/863310000);
  const Dr=D*DEG, Mr=M*DEG, Mpr=Mp*DEG, Fr=F*DEG;
  let sumL = 0;
  const tm = MOON_TERMS;
  for (let k = 0; k < tm.length; k += 5){
    sumL += tm[k+4] * Math.sin(tm[k]*Dr + tm[k+1]*Mr + tm[k+2]*Mpr + tm[k+3]*Fr);
  }
  return normDeg(Lp + sumL/1000000);
}

// NASA JPL "Approximate Positions of the Planets" (https://ssd.jpl.nasa.gov/planets/approx_pos.html, read 2026-11-27).
// Main fields = JPL Table 1 (valid 1800-2050 AD; JPL states 400"/600" heliocentric error for Jupiter/Saturn). `far` = Table 2a elements
// plus Table 2b terms (b,c,s,f added to the mean anomaly), used outside 1800-2050 where Table 1 is not valid.
// The older constants here gave Jupiter up to 12' and Saturn up to 31' error vs JPL Horizons (tests/sky3d_planets_vs_jpl_test.js).
const PLANET_ELEMENTS = {
  mercury:{a:0.38709927,aRate:3.7e-07,e:0.20563593,eRate:1.906e-05,i:7.00497902,iRate:-0.00594749,L:252.2503235,Lrate:149472.67411175,peri:77.45779628,periRate:0.16047689,node:48.33076593,nodeRate:-0.12534081},
  venus:{a:0.72333566,aRate:3.9e-06,e:0.00677672,eRate:-4.107e-05,i:3.39467605,iRate:-0.0007889,L:181.9790995,Lrate:58517.81538729,peri:131.60246718,periRate:0.00268329,node:76.67984255,nodeRate:-0.27769418},
  mars:{a:1.52371034,aRate:1.847e-05,e:0.0933941,eRate:7.882e-05,i:1.84969142,iRate:-0.00813131,L:-4.55343205,Lrate:19140.30268499,peri:-23.94362959,periRate:0.44441088,node:49.55953891,nodeRate:-0.29257343},
  jupiter:{a:5.202887,aRate:-0.00011607,e:0.04838624,eRate:-0.00013253,i:1.30439695,iRate:-0.00183714,L:34.39644051,Lrate:3034.74612775,peri:14.72847983,periRate:0.21252668,node:100.47390909,nodeRate:0.20469106,far:{a:5.20248019,aRate:-2.864e-05,e:0.0485359,eRate:0.00018026,i:1.29861416,iRate:-0.00322699,L:34.33479152,Lrate:3034.90371757,peri:14.27495244,periRate:0.18199196,node:100.29282654,nodeRate:0.13024619,b:-0.00012452,c:0.06064060,s:-0.35635438,f:38.35125}},
  saturn:{a:9.53667594,aRate:-0.0012506,e:0.05386179,eRate:-0.00050991,i:2.48599187,iRate:0.00193609,L:49.95424423,Lrate:1222.49362201,peri:92.59887831,periRate:-0.41897216,node:113.66242448,nodeRate:-0.28867794,far:{a:9.54149883,aRate:-3.065e-05,e:0.05550825,eRate:-0.00032044,i:2.49424102,iRate:0.00451969,L:50.07571329,Lrate:1222.11494724,peri:92.86136063,periRate:0.54179478,node:113.63998702,nodeRate:-0.25015002,b:0.00025899,c:-0.13434469,s:0.87320147,f:38.35125}},
  uranus:{a:19.18916464,aRate:-0.00196176,e:0.04725744,eRate:-4.397e-05,i:0.77263783,iRate:-0.00242939,L:313.23810451,Lrate:428.48202785,peri:170.9542763,periRate:0.40805281,node:74.01692503,nodeRate:0.04240589,far:{a:19.18797948,aRate:-0.00020455,e:0.0468574,eRate:-1.55e-05,i:0.77298127,iRate:-0.00180155,L:314.20276625,Lrate:428.49512595,peri:172.43404441,periRate:0.09266985,node:73.96250215,nodeRate:0.05739699,b:0.00058331,c:-0.97731848,s:0.17689245,f:7.67025}},
  neptune:{a:30.06992276,aRate:0.00026291,e:0.00859048,eRate:5.105e-05,i:1.77004347,iRate:0.00035372,L:-55.12002969,Lrate:218.45945325,peri:44.96476227,periRate:-0.32241464,node:131.78422574,nodeRate:-0.00508664,far:{a:30.06952752,aRate:6.447e-05,e:0.00895439,eRate:8.18e-06,i:1.7700552,iRate:0.000224,L:304.22289287,Lrate:218.46515314,peri:46.68158724,periRate:0.01009938,node:131.78635853,nodeRate:-0.00606302,b:-0.00041348,c:0.68346318,s:-0.10162547,f:7.67025}},
  pluto:{a:39.48686035,e:0.24885238,i:17.14104260,L:238.96535011,Lrate:145.18042903,peri:224.09702598,periRate:-0.04062942,node:110.30167986,nodeRate:-0.01183482}
};
const EARTH_ELEMENTS = {a:1.00000261,aRate:5.62e-06,e:0.01671123,eRate:-4.392e-05,i:-1.531e-05,iRate:-0.01294668,L:100.46457166,Lrate:35999.37244981,peri:102.93768193,periRate:0.32327364,node:0,nodeRate:0};   // JPL Table 1, Earth-Moon barycentre

function solveKepler(M, e){
  let E = M;
  for (let i=0;i<50;i++){
    const dE = (E - e*Math.sin(E) - M) / (1 - e*Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}
function heliocentricPos(elements, T){
  if (elements.far && (T<-2||T>0.5)) elements = elements.far;   // outside 1800-2050: JPL Table 2a/2b
  const a=elements.a+(elements.aRate||0)*T, e=elements.e+(elements.eRate||0)*T, i=(elements.i+(elements.iRate||0)*T)*DEG;
  const L = normDeg(elements.L + elements.Lrate*T)*DEG;
  const peri = normDeg(elements.peri + elements.periRate*T)*DEG;
  const node = normDeg(elements.node + elements.nodeRate*T)*DEG;
  let M = L - peri;
  if (elements.f) M += (elements.b*T*T + elements.c*Math.cos(elements.f*T*DEG) + elements.s*Math.sin(elements.f*T*DEG))*DEG;   // JPL Table 2b terms
  const E = solveKepler(normDeg(M*RAD)*DEG, e);
  const xv = a*(Math.cos(E)-e);
  const yv = a*(Math.sqrt(1-e*e)*Math.sin(E));
  const v = Math.atan2(yv,xv);
  const r = Math.sqrt(xv*xv+yv*yv);
  const omega = peri - node;
  const xh = r*(Math.cos(node)*Math.cos(v+omega) - Math.sin(node)*Math.sin(v+omega)*Math.cos(i));
  const yh = r*(Math.sin(node)*Math.cos(v+omega) + Math.cos(node)*Math.sin(v+omega)*Math.cos(i));
  return {x:xh,y:yh};
}
function planetGeocentricLongitude(name, jd){
  const T = (jdTT(jd)-J2000)/36525.0;
  const earth = heliocentricPos(EARTH_ELEMENTS,T);
  const planet = heliocentricPos(PLANET_ELEMENTS[name],T);
  const xg = planet.x-earth.x, yg = planet.y-earth.y;
  // Elements are referred to the fixed J2000 equinox; the ayanamsa is subtracted from tropical-of-DATE longitudes
  // (as for Sun/Moon/Rahu), so add the general precession since J2000 to put all bodies in the same frame.
  return normDeg(Math.atan2(yg,xg)*RAD + 1.3969713*T + 0.0003086*T*T);
}
function isRetrograde(name, jd){
  const l1 = planetGeocentricLongitude(name, jd-0.25);
  const l2 = planetGeocentricLongitude(name, jd+0.25);
  let diff = l2-l1;
  if (diff>180) diff-=360; if (diff<-180) diff+=360;
  return diff<0;
}
function rahuLongitude(jd){
  const T = (jdTT(jd)-J2000)/36525.0;
  return normDeg(125.0445479 - 1934.1362891*T + 0.0020754*T*T + T*T*T/467441 - T*T*T*T/60616000);
}

function getSiderealLongitudeAt(name, jd){
  const ayan = lahiriAyanamsa(jd);
  let tropical;
  switch(name){
    case "Sun": tropical = sunLongitude(jd); break;
    case "Moon": tropical = moonLongitude(jd); break;
    case "Mercury": tropical = planetGeocentricLongitude("mercury", jd); break;
    case "Venus": tropical = planetGeocentricLongitude("venus", jd); break;
    case "Mars": tropical = planetGeocentricLongitude("mars", jd); break;
    case "Jupiter": tropical = planetGeocentricLongitude("jupiter", jd); break;
    case "Saturn": tropical = planetGeocentricLongitude("saturn", jd); break;
    case "Rahu": return normDeg(rahuLongitude(jd) - ayan);
    case "Ketu": return normDeg(rahuLongitude(jd) - ayan + 180);
  }
  return normDeg(tropical - ayan);
}

function getPlanetSpeed(name, jd){
  if (name === "Rahu" || name === "Ketu"){
    const T = (jd-J2000)/36525.0;
    const dTdJD = 1/36525.0;
    const speed = (-1934.1362891 + 2*0.0020754*T + 3*T*T/467441 - 4*T*T*T/60616000) * dTdJD;
    return speed; 
  }
  const dt = 0.5; 
  const l1 = getSiderealLongitudeAt(name, jd-dt);
  const l2 = getSiderealLongitudeAt(name, jd+dt);
  let diff = l2 - l1;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff / (2*dt);
}

