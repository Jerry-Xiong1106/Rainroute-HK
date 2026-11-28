(() => {
    'use strict';

    const width = 1000;
    const height = 650;
    const waveLimit = 225;
    const waveSpeed = 80;
    const trailLength = 97;
    const waveDuration = 1000 * (waveLimit + trailLength) / waveSpeed;
    const bands = [
        {near: 0, far: 12, color: '#038770', weight: 4.0},
        {near: 12, far: 32, color: '#2eae97e0', weight: 3.0},
        {near: 32, far: 60, color: '#61c7b49e', weight: 2.1},
        {near: 60, far: trailLength, color: '#91d9cb4f', weight: 1.3}
    ];

    function line(points) {
        const distances = [0];
        for (let i = 1; i < points.length; i++) {
            const [x, y] = points[i];
            const [a, b] = points[i - 1];
            distances.push(distances[i - 1] + Math.hypot(x - a, y - b));
        }
        return {points, distances, length: distances.at(-1)};
    }

    function addLine(path, points) {
        path.moveTo(...points[0]);
        for (let i = 1; i < points.length; i++) path.lineTo(...points[i]);
    }

    function addSlice(path, {points, distances}, start, end) {
        let i = 1;
        while (distances[i] <= start) i++;
        for (; i < points.length && distances[i - 1] < end; i++) {
            const length = distances[i] - distances[i - 1];
            if (length === 0) continue;
            const [a, b] = points[i - 1];
            const [x, y] = points[i];
            const sample = d => {
                const fraction = (d - distances[i - 1]) / length;
                return [a + (x - a) * fraction, b + (y - b) * fraction];
            };
            if (start >= distances[i - 1]) path.moveTo(...sample(start));
            path.lineTo(...sample(Math.min(end, distances[i])));
        }
    }

    async function readNetwork(encoded) {
        const bytes = Uint8Array.from(atob(encoded.roads), char => char.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const data = new DataView(await new Response(stream).arrayBuffer());
        const edges = [];
        const nodes = [];
        const junctions = new Map();
        const streets = new Path2D();
        const main = new Path2D();
        let offset = 0;
        function take() {
            const value = data.getUint16(offset, true);
            offset += 2;
            return value;
        }
        function junction(x, y) {
            const key = x + y * 32768;
            if (!junctions.has(key)) {
                junctions.set(key, nodes.length);
                nodes.push([]);
            }
            return junctions.get(key);
        }
        while (offset < data.byteLength) {
            const count = take();
            const major = take();
            const vertices = Array.from({length: count}, () => [take(), take()]);
            const a = junction(...vertices[0]);
            const b = junction(...vertices.at(-1));
            const points = vertices.map(([x, y]) => [x / encoded.precision, y / encoded.precision]);
            const result = line(points);
            const bounds = points.reduce(([l, t, r, b], [x, y]) =>
                [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)], [Infinity, Infinity, -Infinity, -Infinity]);
            const edge = {...result, a, b, bounds};
            nodes[a].push(edge);
            if (a !== b) nodes[b].push(edge);
            edges.push(edge);
            addLine(major ? main : streets, points);
        }
        if (edges.length !== encoded.roadCount) throw Error('Incomplete welcome road network');
        return {edges, nodes, streets, main};
    }

    function closestRoad(edges, x, y) {
        let match;
        let best = Infinity;
        for (const edge of edges) {
            const [left, top, right, bottom] = edge.bounds;
            const dx = Math.max(left - x, 0, x - right);
            const dy = Math.max(top - y, 0, y - bottom);
            if (dx * dx + dy * dy >= best) continue;
            const {points, distances} = edge;
            for (let i = 1; i < points.length; i++) {
                const [a, b] = points[i - 1];
                const [c, d] = points[i];
                const dx = c - a, dy = d - b;
                const fraction = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
                const ox = a + dx * fraction, oy = b + dy * fraction;
                const distance = (x - ox)**2 + (y - oy)**2;
                if (distance >= best) continue;
                best = distance;
                match = {edge, offset: distances[i - 1] + fraction * (distances[i] - distances[i - 1]), x: ox, y: oy};
            }
        }
        return match;
    }

    // Fronts expand by network distance from the snapped point.
    function wavePaths(network, origin) {
        const {edge: seed, offset} = origin;
        const known = new Float64Array(network.nodes.length).fill(Infinity);
        const reached = new Set();
        const queue = [];
        function push(node, value) {
            if (value >= known[node] || value >= waveLimit) return;
            known[node] = value;
            let i = queue.length;
            queue.push({node, value});
            let parent = (i - 1) >> 1;
            while (i > 0 && queue[parent].value > value) {
                [queue[parent], queue[i]] = [queue[i], queue[parent]];
                i = parent;
                parent = (i - 1) >> 1;
            }
        }
        function pop() {
            const minimum = queue[0];
            const last = queue.pop();
            if (!queue.length) return minimum;
            queue[0] = last;
            let i = 0;
            while (i * 2 + 1 < queue.length) {
                const left = i * 2 + 1;
                const right = left + 1;
                const next = right < queue.length && queue[right].value < queue[left].value ? right : left;
                if (queue[i].value <= queue[next].value) break;
                [queue[i], queue[next]] = [queue[next], queue[i]];
                i = next;
            }
            return minimum;
        }

        push(seed.a, offset);
        push(seed.b, seed.length - offset);
        while (queue.length) {
            const {node, value} = pop();
            if (value !== known[node]) continue;
            for (const edge of network.nodes[node]) {
                reached.add(edge);
                push(edge.a === node ? edge.b : edge.a, value + edge.length);
            }
        }
        const arcs = [];
        function arc(edge, origin, extent, arrival, direction) {
            const length = Math.min(extent, waveLimit - arrival);
            if (length > 0) arcs.push({edge, origin, length, arrival, direction});
        }
        reached.delete(seed);
        for (const edge of reached) {
            const a = known[edge.a], b = known[edge.b];
            const meet = Math.max(0, Math.min(edge.length, (b + edge.length - a) / 2));
            arc(edge, 0, meet, a, 1);
            arc(edge, edge.length, edge.length - meet, b, -1);
        }
        arc(seed, offset, offset, 0, -1);
        arc(seed, offset, seed.length - offset, 0, 1);
        return arcs.sort((a, b) => a.arrival - b.arrival);
    }

    function create({entry, terrain, staticCanvas, flowCanvas, reduced, atlas}) {
        const ctx = flowCanvas.getContext('2d');
        const base = staticCanvas.getContext('2d');
        for (const context of [ctx, base]) {
            context.lineCap = context.lineJoin = 'round';
        }
        const outline = line(atlas.boundary);
        const outlinePath = new Path2D();
        addLine(outlinePath, outline.points);
        const northernStart = outline.points.reduce((best, point, i) =>
            point[1] + Math.abs(point[0] - width / 2) * .36 < best.score
                ? {score: point[1] + Math.abs(point[0] - width / 2) * .36, distance: outline.distances[i]} : best,
        {score: Infinity, distance: 0}).distance;
        terrain.src = atlas.terrain;
        let wave;
        let network;
        let pending;
        let running = true;
        let frame = 0;
        let latestClick = -Infinity;
        let previousFrame = -Infinity;
        const start = performance.now();

        function drawBase() {
            base.clearRect(0, 0, width, height);
            if (network) {
                base.strokeStyle = '#91a99d4b';
                base.lineWidth = .58;
                base.stroke(network.streets);
                base.strokeStyle = '#53796b73';
                base.lineWidth = 1.05;
                base.stroke(network.main);
            }
            base.strokeStyle = '#80a99791';
            base.lineWidth = 1.25;
            base.stroke(outlinePath);
        }
        function drawBoundary(now, opacity) {
            const distance = northernStart + (now - start) * .079;
            for (let i = 0; i < 9; i++) {
                const tail = 139 - i * 15;
                const from = (distance - tail + outline.length) % outline.length;
                const end = from + 17;
                const path = new Path2D();
                addSlice(path, outline, from, Math.min(end, outline.length));
                if (end > outline.length) addSlice(path, outline, 0, end - outline.length);
                ctx.strokeStyle = 'rgba(24, 129, 105, ' + ((.16 + i * .095) * opacity) + ')';
                ctx.lineWidth = 1.2 + i * .15;
                ctx.stroke(path);
            }
        }
        function drawWave(effect, now) {
            const age = (now - effect.start) / 1000;
            if (age < .55) {
                ctx.strokeStyle = 'rgba(21, 147, 121, ' + (.7 * (1 - age / .55)) + ')';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(effect.x, effect.y, 3 + age * 31, 0, Math.PI * 2);
                ctx.stroke();
            }
            const distance = age * waveSpeed;
            const paths = bands.map(() => new Path2D());
            for (const arc of effect.arcs) {
                if (arc.arrival >= distance) break;
                const head = distance - arc.arrival;
                if (head - trailLength >= arc.length) continue;
                for (let i = 0; i < bands.length; i++) {
                    const {near, far} = bands[i];
                    const first = Math.max(0, head - far);
                    const last = Math.min(arc.length, head - near);
                    if (first >= last) continue;
                    const p = arc.origin + arc.direction * first;
                    const q = arc.origin + arc.direction * last;
                    addSlice(paths[i], arc.edge, Math.min(p, q), Math.max(p, q));
                }
            }
            for (let i = bands.length - 1; i >= 0; i--) {
                ctx.strokeStyle = bands[i].color;
                ctx.lineWidth = bands[i].weight;
                ctx.stroke(paths[i]);
            }
        }
        function animate(now) {
            frame = requestAnimationFrame(animate);
            if (now - previousFrame < 29) return;
            previousFrame = now;
            ctx.clearRect(0, 0, width, height);
            const idle = now - latestClick;
            if (idle >= waveDuration) wave = null;
            if (network) {
                ctx.setLineDash([2, 5, 5, 25]);
                ctx.lineDashOffset = -now * .026;
                ctx.lineWidth = 2.1;
                ctx.strokeStyle = wave ? '#168c774f' : '#168c779e';
                ctx.stroke(network.main);
                ctx.setLineDash([]);
            }
            const boundaryOpacity = wave ? Math.max(0, 1 - idle / 260)
                : Math.max(0, Math.min(1, (idle - waveDuration) / 500));
            if (boundaryOpacity > 0) drawBoundary(now, boundaryOpacity);
            if (wave) drawWave(wave, now);
        }
        function clickAt({x, y}) {
            if (!network) {
                pending ??= {x, y};
                return;
            }
            const now = performance.now();
            if (now - latestClick < waveDuration) return;
            const origin = closestRoad(network.edges, x, y);
            if (!origin) return;
            latestClick = now;
            wave = {x, y, start: now, arcs: wavePaths(network, origin)};
        }
        function pointer(event) {
            if (event.button !== 0 || reduced.matches || event.target.closest('button, a')) return;
            const bounds = flowCanvas.getBoundingClientRect();
            const x = (event.clientX - bounds.left) / bounds.width * width;
            const y = (event.clientY - bounds.top) / bounds.height * height;
            if (x >= 0 && x <= width && y >= 0 && y <= height) clickAt({x, y});
        }
        function syncMotion() {
            if (!running || reduced.matches) {
                cancelAnimationFrame(frame);
                frame = 0;
                latestClick = -Infinity;
                wave = null;
                pending = null;
                ctx.clearRect(0, 0, width, height);
            } else if (!frame) {
                frame = requestAnimationFrame(animate);
            }
        }
        entry.addEventListener('pointerdown', pointer);
        reduced.addEventListener('change', syncMotion);
        drawBase();
        syncMotion();
        readNetwork(atlas).then(data => {
            if (!running) return;
            network = data;
            drawBase();
            if (pending) clickAt(pending);
            pending = null;
        }).catch(error => console.warn('Welcome road network could not load:', error.message));
        return () => {
            running = false;
            syncMotion();
            entry.removeEventListener('pointerdown', pointer);
            reduced.removeEventListener('change', syncMotion);
        };
    }

    window.rainrouteEntryMap = {create};
})();
