/* ============================================================
   NOVA BTP — NOVA DRAW PARAMETRIC CORE
   VERSION 0.1.0
   Géométrie métier indépendante de l'écran.
   Unité interne : millimètre.
   Dépendance facultative : NOVA_GEOMETRY pour validation avancée.
   ============================================================ */

(function (global) {
"use strict";

const VERSION = "0.1.0";
const EPSILON = 0.001;
let vertexSequence = 0;

function finite(value, label) {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error((label || "Valeur") + " invalide.");
    return n;
}

function positive(value, label) {
    const n = finite(value, label);
    if (n <= 0) throw new Error((label || "Dimension") + " doit être positive.");
    return n;
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function makeVertex(x, y, id) {
    vertexSequence += 1;
    return {
        id: id == null ? "V" + vertexSequence : String(id),
        x: finite(x, "Coordonnée X"),
        y: finite(y, "Coordonnée Y")
    };
}

function distance(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

function normalizeVector(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length <= EPSILON) throw new Error("Un segment ne peut pas être nul.");
    return { x: dx / length, y: dy / length };
}

function signedArea(vertices) {
    let sum = 0;
    for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        sum += a.x * b.y - b.x * a.y;
    }
    return sum / 2;
}

function cross(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function orientation(a, b, c) {
    const value = cross(a, b, c);
    return Math.abs(value) <= EPSILON ? 0 : (value > 0 ? 1 : -1);
}

function onSegment(a, b, p) {
    return orientation(a, b, p) === 0 &&
        p.x >= Math.min(a.x, b.x) - EPSILON &&
        p.x <= Math.max(a.x, b.x) + EPSILON &&
        p.y >= Math.min(a.y, b.y) - EPSILON &&
        p.y <= Math.max(a.y, b.y) + EPSILON;
}

function segmentsIntersect(a, b, c, d) {
    const o1 = orientation(a, b, c);
    const o2 = orientation(a, b, d);
    const o3 = orientation(c, d, a);
    const o4 = orientation(c, d, b);
    if (o1 !== o2 && o3 !== o4) return true;
    return (o1 === 0 && onSegment(a, b, c)) ||
        (o2 === 0 && onSegment(a, b, d)) ||
        (o3 === 0 && onSegment(c, d, a)) ||
        (o4 === 0 && onSegment(c, d, b));
}

function basicValidation(vertices, closed) {
    const errors = [];
    if (!Array.isArray(vertices) || vertices.length < (closed ? 3 : 1)) {
        errors.push(closed ? "Trois sommets minimum." : "Aucun sommet.");
        return { valid: false, errors };
    }
    const ids = vertices.map(function (p) { return p.id; });
    if (new Set(ids).size !== ids.length) errors.push("Identifiants de sommets en double.");
    for (let i = 0; i < vertices.length; i++) {
        const next = vertices[(i + 1) % vertices.length];
        if (closed || i < vertices.length - 1) {
            if (distance(vertices[i], next) <= EPSILON) {
                errors.push("Segment nul au sommet " + (i + 1) + ".");
            }
        }
    }
    if (closed) {
        for (let i = 0; i < vertices.length; i++) {
            const a = vertices[i];
            const b = vertices[(i + 1) % vertices.length];
            for (let j = i + 1; j < vertices.length; j++) {
                const adjacent = j === i + 1 || (i === 0 && j === vertices.length - 1);
                if (adjacent) continue;
                const c = vertices[j];
                const d = vertices[(j + 1) % vertices.length];
                if (segmentsIntersect(a, b, c, d)) {
                    errors.push("Croisement ou contact entre les murs " + (i + 1) + " et " + (j + 1) + ".");
                }
            }
        }
        if (Math.abs(signedArea(vertices)) <= EPSILON) {
            errors.push("Surface nulle ou géométrie dégénérée.");
        }
    }
    if (closed && global.NOVA_GEOMETRY &&
        typeof global.NOVA_GEOMETRY.validatePolygon === "function") {
        const result = global.NOVA_GEOMETRY.validatePolygon(vertices);
        result.errors.forEach(function (error) {
            if (errors.indexOf(error) === -1) errors.push(error);
        });
    }
    return { valid: errors.length === 0, errors };
}

function createRoom(vertices, options) {
    const opts = options || {};
    if (!Array.isArray(vertices)) throw new Error("Liste de sommets invalide.");
    const normalized = vertices.map(function (p) {
        return makeVertex(p.x, p.y, p.id);
    });
    const room = {
        type: "NOVA_PARAMETRIC_ROOM",
        version: VERSION,
        units: "mm",
        id: String(opts.id || "NOVA-ROOM-PARAMETRIC"),
        name: String(opts.name || "Nouvelle pièce"),
        closed: opts.closed !== false,
        vertices: normalized,
        constraints: {
            horizontalEdges: [],
            verticalEdges: [],
            fixedVertices: [],
            edgeLengthsMm: {},
            dimensions: {}
        },
        metadata: {
            source: String(opts.source || "custom"),
            createdAt: new Date().toISOString()
        }
    };
    if (opts.constraints) room.constraints = Object.assign(room.constraints, clone(opts.constraints));
    const validation = basicValidation(room.vertices, room.closed);
    if (room.closed && !validation.valid) throw new Error(validation.errors.join(" "));
    return room;
}

function createRectangle(lengthMm, widthMm, options) {
    const length = positive(lengthMm, "Longueur");
    const width = positive(widthMm, "Largeur");
    const opts = options || {};
    const origin = opts.origin || { x: 0, y: 0 };
    const angle = finite(opts.angleDeg == null ? 0 : opts.angleDeg, "Angle") * Math.PI / 180;
    const ux = { x: Math.cos(angle), y: Math.sin(angle) };
    const uy = { x: -Math.sin(angle), y: Math.cos(angle) };
    const a = { x: finite(origin.x, "Origine X"), y: finite(origin.y, "Origine Y") };
    const b = { x: a.x + ux.x * length, y: a.y + ux.y * length };
    const d = { x: a.x + uy.x * width, y: a.y + uy.y * width };
    const c = { x: b.x + uy.x * width, y: b.y + uy.y * width };
    const room = createRoom([a, b, c, d], {
        id: opts.id,
        name: opts.name || "Pièce rectangulaire",
        closed: true,
        source: "rectangle"
    });
    room.constraints.horizontalEdges = angle === 0 ? [0, 2] : [];
    room.constraints.verticalEdges = angle === 0 ? [1, 3] : [];
    room.constraints.fixedVertices = [room.vertices[0].id];
    room.constraints.dimensions = {
        lengthMm: length,
        widthMm: width,
        orientationAngleDeg: finite(opts.angleDeg == null ? 0 : opts.angleDeg, "Angle")
    };
    room.metadata.source = "rectangle";
    return room;
}

function validateRoom(room) {
    if (!room || room.type !== "NOVA_PARAMETRIC_ROOM" || !Array.isArray(room.vertices)) {
        throw new Error("Modèle de pièce paramétrique invalide.");
    }
    return basicValidation(room.vertices, room.closed);
}

function setRectangleDimension(room, dimension, valueMm) {
    if (!room || room.metadata.source !== "rectangle" || room.vertices.length !== 4) {
        throw new Error("Cette opération est réservée aux pièces rectangulaires paramétrées.");
    }
    if (dimension !== "length" && dimension !== "width") {
        throw new Error("Dimension attendue : length ou width.");
    }
    const value = positive(valueMm, "Cote");
    const a = room.vertices[0];
    const b = room.vertices[1];
    const d = room.vertices[3];
    const ux = normalizeVector(a, b);
    const uy = normalizeVector(a, d);
    const length = dimension === "length" ? value : room.constraints.dimensions.lengthMm;
    const width = dimension === "width" ? value : room.constraints.dimensions.widthMm;

    room.vertices[1] = { id: room.vertices[1].id, x: a.x + ux.x * length, y: a.y + ux.y * length };
    room.vertices[3] = { id: room.vertices[3].id, x: a.x + uy.x * width, y: a.y + uy.y * width };
    room.vertices[2] = {
        id: room.vertices[2].id,
        x: room.vertices[1].x + uy.x * width,
        y: room.vertices[1].y + uy.y * width
    };
    room.constraints.dimensions.lengthMm = length;
    room.constraints.dimensions.widthMm = width;
    const result = validateRoom(room);
    if (!result.valid) throw new Error(result.errors.join(" "));
    return clone(room);
}

function moveVertex(room, vertexId, xMm, yMm, options) {
    const opts = options || {};
    const index = room.vertices.findIndex(function (p) { return p.id === String(vertexId); });
    if (index < 0) throw new Error("Sommet introuvable : " + vertexId);
    if ((room.constraints.fixedVertices || []).indexOf(String(vertexId)) !== -1 && !opts.force) {
        throw new Error("Ce sommet est verrouillé.");
    }
    const next = { id: room.vertices[index].id, x: finite(xMm, "Coordonnée X"), y: finite(yMm, "Coordonnée Y") };
    if (opts.axis === "x") next.y = room.vertices[index].y;
    if (opts.axis === "y") next.x = room.vertices[index].x;
    const previous = room.vertices[index];
    room.vertices[index] = next;
    const result = validateRoom(room);
    if (!result.valid && room.closed) {
        room.vertices[index] = previous;
        throw new Error(result.errors.join(" "));
    }
    return clone(next);
}

function insertVertexOnEdge(room, edgeIndex, xMm, yMm, toleranceMm) {
    const count = room.vertices.length;
    const max = room.closed ? count - 1 : count - 2;
    if (!Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex > max) {
        throw new Error("Indice de mur invalide.");
    }
    const a = room.vertices[edgeIndex];
    const b = room.vertices[(edgeIndex + 1) % count];
    const p = { x: finite(xMm, "Coordonnée X"), y: finite(yMm, "Coordonnée Y") };
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 <= EPSILON * EPSILON) throw new Error("Impossible d'insérer un point sur un mur nul.");
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    const clamped = Math.max(0, Math.min(1, t));
    const projected = { x: a.x + clamped * dx, y: a.y + clamped * dy };
    const tolerance = toleranceMm == null ? 1 : positive(toleranceMm, "Tolérance");
    if (distance(p, projected) > tolerance || clamped <= EPSILON || clamped >= 1 - EPSILON) {
        throw new Error("Le point doit se trouver sur le mur, entre ses extrémités.");
    }
    const vertex = makeVertex(projected.x, projected.y);
    room.vertices.splice(edgeIndex + 1, 0, vertex);
    return { vertex: clone(vertex), index: edgeIndex + 1 };
}

function removeVertex(room, vertexId) {
    const index = room.vertices.findIndex(function (p) { return p.id === String(vertexId); });
    if (index < 0) throw new Error("Sommet introuvable : " + vertexId);
    if (room.vertices.length <= (room.closed ? 3 : 1)) {
        throw new Error("Suppression impossible : nombre minimal de sommets atteint.");
    }
    const removed = room.vertices.splice(index, 1)[0];
    const result = validateRoom(room);
    if (room.closed && !result.valid) {
        room.vertices.splice(index, 0, removed);
        throw new Error(result.errors.join(" "));
    }
    return clone(removed);
}


function setPolygonWallLength(room, edgeIndex, targetLengthMm) {
    if (!room || room.type !== "NOVA_PARAMETRIC_ROOM" || !room.closed) {
        throw new Error("Une pièce polygonale fermée est nécessaire.");
    }
    const count = room.vertices.length;
    if (!Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= count) {
        throw new Error("Indice de mur invalide.");
    }
    const target = positive(targetLengthMm, "Longueur du mur");
    const start = room.vertices[edgeIndex];
    const endIndex = (edgeIndex + 1) % count;
    const end = room.vertices[endIndex];
    const direction = normalizeVector(start, end);
    const oldLength = distance(start, end);
    const delta = {
        x: direction.x * (target - oldLength),
        y: direction.y * (target - oldLength)
    };

    // Le sommet de départ reste fixe. Le sommet d'arrivée et tous les
    // sommets suivants sont translatés du même vecteur, jusqu'au départ.
    const shifted = [];
    let cursor = endIndex;
    while (cursor !== edgeIndex) {
        shifted.push(cursor);
        cursor = (cursor + 1) % count;
    }

    const fixed = room.constraints.fixedVertices || [];
    const blocked = shifted.find(function (index) {
        return fixed.indexOf(room.vertices[index].id) !== -1;
    });
    if (blocked !== undefined) {
        throw new Error("Modification refusée : le sommet verrouillé " +
            room.vertices[blocked].id + " empêche le recalcul du contour.");
    }

    const original = clone(room);
    shifted.forEach(function (index) {
        room.vertices[index] = {
            id: room.vertices[index].id,
            x: room.vertices[index].x + delta.x,
            y: room.vertices[index].y + delta.y
        };
    });

    const edgeLengths = room.constraints.edgeLengthsMm || {};
    const horizontal = room.constraints.horizontalEdges || [];
    const vertical = room.constraints.verticalEdges || [];
    const changedBoundaryEdge = (edgeIndex - 1 + count) % count;
    const tolerance = 0.01;
    const failures = [];

    Object.keys(edgeLengths).forEach(function (key) {
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= count) return;
        const actual = distance(room.vertices[index], room.vertices[(index + 1) % count]);
        const expected = index === edgeIndex ? target : Number(edgeLengths[key]);
        if (Math.abs(actual - expected) > tolerance) {
            failures.push("La longueur verrouillée du mur " + (index + 1) + " serait modifiée.");
        }
    });
    horizontal.forEach(function (index) {
        const a = room.vertices[index], b = room.vertices[(index + 1) % count];
        if (!a || !b || Math.abs(a.y - b.y) > tolerance) {
            failures.push("L'horizontalité du mur " + (index + 1) + " ne peut pas être conservée.");
        }
    });
    vertical.forEach(function (index) {
        const a = room.vertices[index], b = room.vertices[(index + 1) % count];
        if (!a || !b || Math.abs(a.x - b.x) > tolerance) {
            failures.push("La verticalité du mur " + (index + 1) + " ne peut pas être conservée.");
        }
    });

    const validation = basicValidation(room.vertices, true);
    if (!validation.valid) failures.push.apply(failures, validation.errors);
    if (failures.length) {
        room.vertices = original.vertices;
        room.constraints = original.constraints;
        room.metadata = original.metadata;
        throw new Error("Modification refusée : " + failures.join(" "));
    }

    // La cote explicitement modifiée devient la nouvelle référence.
    if (room.constraints.edgeLengthsMm && Object.prototype.hasOwnProperty.call(room.constraints.edgeLengthsMm, edgeIndex)) {
        room.constraints.edgeLengthsMm[edgeIndex] = target;
    }
    room.metadata.lastDimensionEdit = {
        edgeIndex: edgeIndex,
        fromVertexId: start.id,
        toVertexId: end.id,
        requestedLengthMm: target,
        changedBoundaryEdgeIndex: changedBoundaryEdge
    };
    return clone(room);
}

function getMeasurements(room) {
    const vertices = room.vertices;
    let perimeter = 0;
    for (let i = 0; i < vertices.length; i++) {
        if (!room.closed && i === vertices.length - 1) break;
        perimeter += distance(vertices[i], vertices[(i + 1) % vertices.length]);
    }
    return {
        vertexCount: vertices.length,
        perimeterMm: perimeter,
        areaMm2: room.closed ? Math.abs(signedArea(vertices)) : null,
        areaM2: room.closed ? Math.abs(signedArea(vertices)) / 1000000 : null,
        walls: vertices.map(function (p, i) {
            if (!room.closed && i === vertices.length - 1) return null;
            const next = vertices[(i + 1) % vertices.length];
            return { index: i, from: p.id, to: next.id, lengthMm: distance(p, next) };
        }).filter(Boolean)
    };
}

function createHistory(initialState, limit) {
    const max = Math.max(2, Math.floor(finite(limit == null ? 100 : limit, "Limite historique")));
    let past = [];
    let present = clone(initialState);
    let future = [];
    return {
        getState: function () { return clone(present); },
        commit: function (nextState) {
            past.push(clone(present));
            if (past.length > max) past.shift();
            present = clone(nextState);
            future = [];
            return clone(present);
        },
        undo: function () {
            if (!past.length) return null;
            future.push(clone(present));
            present = past.pop();
            return clone(present);
        },
        redo: function () {
            if (!future.length) return null;
            past.push(clone(present));
            present = future.pop();
            return clone(present);
        },
        canUndo: function () { return past.length > 0; },
        canRedo: function () { return future.length > 0; }
    };
}

global.NOVA_DRAW_PARAMETRIC = {
    version: VERSION,
    units: "mm",
    createRoom: createRoom,
    createRectangle: createRectangle,
    validateRoom: validateRoom,
    setRectangleDimension: setRectangleDimension,
    setPolygonWallLength: setPolygonWallLength,
    moveVertex: moveVertex,
    insertVertexOnEdge: insertVertexOnEdge,
    removeVertex: removeVertex,
    getMeasurements: getMeasurements,
    createHistory: createHistory
};

console.info("NOVA DRAW PARAMETRIC CORE 0.1.0 chargé.");

})(window);
