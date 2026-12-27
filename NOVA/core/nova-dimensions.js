
/* ============================================================
   NOVA BTP — MOTEUR DE COTATIONS
   VERSION 0.1.0
   Unité interne : millimètre
   Dépendance : aucune
   ============================================================ */

(function (global) {
"use strict";

const EPSILON = 0.000001;

function number(value, label) {
    const n = Number(value);

    if (!Number.isFinite(n)) {
        throw new Error((label || "Valeur") + " invalide.");
    }

    return n;
}

function point(p, label) {
    if (!p || typeof p !== "object") {
        throw new Error((label || "Point") + " invalide.");
    }

    return {
        x: number(p.x, "Coordonnée X"),
        y: number(p.y, "Coordonnée Y")
    };
}

function distance(a, b) {
    const p1 = point(a, "Point A");
    const p2 = point(b, "Point B");

    return Math.hypot(
        p2.x - p1.x,
        p2.y - p1.y
    );
}

function normalizeAngle(angle) {
    let result = angle % 360;

    if (result < 0) result += 360;

    return result;
}

/* ============================================================
   MESURE D'UN SEGMENT
   ============================================================ */

function measureSegment(a, b) {
    const p1 = point(a, "Départ");
    const p2 = point(b, "Arrivée");

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = Math.hypot(dx, dy);

    if (length <= EPSILON) {
        throw new Error("Impossible de mesurer un segment nul.");
    }

    const angleRad = Math.atan2(dy, dx);
    const angleDeg = normalizeAngle(
        angleRad * 180 / Math.PI
    );

    return {
        start: p1,
        end: p2,
        dxMm: dx,
        dyMm: dy,
        lengthMm: length,
        lengthRoundedMm: Math.round(length * 1000) / 1000,
        angleRad,
        angleDeg,
        angleRoundedDeg: Math.round(angleDeg * 1000) / 1000
    };
}

/* ============================================================
   ANGLE ENTRE TROIS POINTS
   B EST LE SOMMET DE L'ANGLE A-B-C
   ============================================================ */

function measureAngle(a, vertex, c) {
    const p1 = point(a, "Point A");
    const p2 = point(vertex, "Sommet");
    const p3 = point(c, "Point C");

    const v1x = p1.x - p2.x;
    const v1y = p1.y - p2.y;

    const v2x = p3.x - p2.x;
    const v2y = p3.y - p2.y;

    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);

    if (l1 <= EPSILON || l2 <= EPSILON) {
        throw new Error("Angle impossible : segment nul.");
    }

    let cosine = (v1x * v2x + v1y * v2y) / (l1 * l2);

    cosine = Math.max(-1, Math.min(1, cosine));

    const angleRad = Math.acos(cosine);
    const angleDeg = angleRad * 180 / Math.PI;

    return {
        angleRad,
        angleDeg,
        angleRoundedDeg: Math.round(angleDeg * 1000) / 1000,
        vertex: p2
    };
}

/* ============================================================
   DISTANCE PERPENDICULAIRE D'UN POINT À UNE DROITE
   ============================================================ */

function perpendicularDistance(p, a, b) {
    const test = point(p, "Point mesuré");
    const start = point(a, "Début de droite");
    const end = point(b, "Fin de droite");

    const dx = end.x - start.x;
    const dy = end.y - start.y;

    const length = Math.hypot(dx, dy);

    if (length <= EPSILON) {
        throw new Error("Droite de référence de longueur nulle.");
    }

    const cross =
        dx * (test.y - start.y) -
        dy * (test.x - start.x);

    const signedDistance = cross / length;

    return {
        distanceMm: Math.abs(signedDistance),
        signedDistanceMm: signedDistance
    };
}

/* ============================================================
   PROJECTION D'UN POINT SUR UN SEGMENT
   ============================================================ */

function projectPointOnSegment(p, a, b) {
    const test = point(p, "Point à projeter");
    const start = point(a, "Début du segment");
    const end = point(b, "Fin du segment");

    const dx = end.x - start.x;
    const dy = end.y - start.y;

    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared <= EPSILON * EPSILON) {
        throw new Error("Segment de projection nul.");
    }

    const rawT = (
        (test.x - start.x) * dx +
        (test.y - start.y) * dy
    ) / lengthSquared;

    const t = Math.max(0, Math.min(1, rawT));

    const projected = {
        x: start.x + t * dx,
        y: start.y + t * dy
    };

    return {
        point: projected,
        positionRatio: t,
        distanceMm: distance(test, projected),
        outsideSegment: rawT < 0 || rawT > 1
    };
}

/* ============================================================
   CONVERSION DES UNITÉS
   ============================================================ */

function convertToMm(value, unit) {
    const n = number(value, "Dimension");

    const factors = {
        mm: 1,
        cm: 10,
        m: 1000
    };

    const u = String(unit || "mm").toLowerCase();

    if (!Object.prototype.hasOwnProperty.call(factors, u)) {
        throw new Error("Unité non reconnue : " + u);
    }

    return n * factors[u];
}

function convertFromMm(valueMm, unit) {
    const n = number(valueMm, "Dimension en mm");

    const factors = {
        mm: 1,
        cm: 10,
        m: 1000
    };

    const u = String(unit || "mm").toLowerCase();

    if (!Object.prototype.hasOwnProperty.call(factors, u)) {
        throw new Error("Unité non reconnue : " + u);
    }

    return n / factors[u];
}

/* ============================================================
   LECTURE D'UNE COTE SAISIE
   Exemples : 2500 / 250,5 / 250 cm / 2,50 m
   Sans unité explicite : millimètres
   ============================================================ */

function parseLength(input, defaultUnit) {
    let value;
    let unit;

    if (typeof input === "number") {
        value = number(input, "Dimension");
        unit = defaultUnit || "mm";
    } else if (typeof input === "string") {
        const cleaned = input
            .trim()
            .replace(/\s+/g, "")
            .replace(",", ".");

        const match = cleaned.match(
            /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(mm|cm|m)?$/i
        );

        if (!match) {
            throw new Error(
                "Format incorrect. Exemple : 2500 mm, 250 cm ou 2,5 m."
            );
        }

        value = Number(match[1]);
        unit = match[2] || defaultUnit || "mm";
    } else {
        throw new Error("Saisie de dimension invalide.");
    }

    if (!Number.isFinite(value) || value <= 0) {
        throw new Error("Une dimension doit être positive.");
    }

    return convertToMm(value, unit);
}

/* ============================================================
   FORMATAGE D'UNE COTE
   ============================================================ */

function formatLength(valueMm, unit, decimals) {
    const u = String(unit || "mm").toLowerCase();
    const d = decimals == null ? 2 : Number(decimals);

    if (!Number.isInteger(d) || d < 0 || d > 6) {
        throw new Error("Nombre de décimales invalide.");
    }

    const value = convertFromMm(valueMm, u);

    return value.toFixed(d).replace(".", ",") + " " + u;
}

/* ============================================================
   CONTRÔLE DE TOLÉRANCE
   ============================================================ */

function compareDimensions(actualMm, expectedMm, toleranceMm) {
    const actual = number(actualMm, "Dimension mesurée");
    const expected = number(expectedMm, "Dimension attendue");
    const tolerance = number(toleranceMm, "Tolérance");

    if (tolerance < 0) {
        throw new Error("La tolérance ne peut pas être négative.");
    }

    const difference = actual - expected;
    const absoluteDifference = Math.abs(difference);

    return {
        actualMm: actual,
        expectedMm: expected,
        differenceMm: difference,
        absoluteDifferenceMm: absoluteDifference,
        toleranceMm: tolerance,
        withinTolerance: absoluteDifference <= tolerance
    };
}

/* ============================================================
   API PUBLIQUE NOVA
   ============================================================ */

global.NOVA_DIMENSIONS = {
    version: "0.1.0",
    units: "mm",

    distance,
    measureSegment,
    measureAngle,
    normalizeAngle,
    perpendicularDistance,
    projectPointOnSegment,

    convertToMm,
    convertFromMm,
    parseLength,
    formatLength,

    compareDimensions
};

console.info("NOVA DIMENSIONS 0.1.0 chargé.");

})(window);
