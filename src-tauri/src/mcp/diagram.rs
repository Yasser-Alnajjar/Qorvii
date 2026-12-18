//! Turns a plain description of a diagram (boxes and arrows between them)
//! into the Excalidraw scene JSON the Notes canvas stores.
//!
//! An AI is good at saying "A calls B", and bad at writing coordinates and
//! element ids. So the tool takes nodes and edges, and this module lays them
//! out in layers and writes the scene: boxes with their text bound inside,
//! arrows bound to the boxes at both ends (so they follow a box that is
//! dragged later). Pure code, no I/O, so it is easy to test.

use std::collections::HashMap;

use rmcp::schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::error::{AppError, AppResult};

pub const MAX_NODES: usize = 200;
pub const MAX_EDGES: usize = 400;
const LABEL_MAX: usize = 300;
const WRAP_AT: usize = 22;

const FONT_SIZE: f64 = 20.0;
const LINE_HEIGHT: f64 = 1.25;
const CHAR_W: f64 = 11.0;
const LAYER_GAP: f64 = 100.0;
const NODE_GAP: f64 = 60.0;
const ARROW_GAP: f64 = 6.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Shape {
    #[default]
    Rectangle,
    Ellipse,
    Diamond,
}

impl Shape {
    fn kind(self) -> &'static str {
        match self {
            Shape::Rectangle => "rectangle",
            Shape::Ellipse => "ellipse",
            Shape::Diamond => "diamond",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    /// Layers run top to bottom.
    #[default]
    Down,
    /// Layers run left to right.
    Right,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct Node {
    /// A short unique name for this box, used by edges (for example "api").
    pub id: String,
    /// The text shown in the box.
    pub label: String,
    #[serde(default)]
    pub shape: Shape,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct Edge {
    pub from: String,
    pub to: String,
    #[serde(default)]
    pub label: Option<String>,
}

/// A box on the canvas: its size is known before it is placed.
struct Placed {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// Builds the scene JSON (the text stored as a diagram note's body).
pub fn scene(nodes: &[Node], edges: &[Edge], direction: Direction) -> AppResult<String> {
    check(nodes, edges)?;
    let index: HashMap<&str, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.id.as_str(), i))
        .collect();
    let links: Vec<(usize, usize)> = edges
        .iter()
        .map(|e| (index[e.from.as_str()], index[e.to.as_str()]))
        .collect();

    let layers = layer_of(nodes.len(), &links);
    let rows = order_layers(nodes.len(), &links, &layers);
    let placed = place(nodes, &rows, direction);

    let mut ids = Ids::new();
    let mut out: Vec<Value> = Vec::new();
    let node_ids: Vec<String> = nodes.iter().map(|_| ids.next("n")).collect();
    // Arrow ids are needed up front: each box lists the arrows bound to it.
    let arrow_ids: Vec<String> = edges.iter().map(|_| ids.next("a")).collect();
    let mut bound: Vec<Vec<Value>> = nodes.iter().map(|_| Vec::new()).collect();
    for (k, (from, to)) in links.iter().enumerate() {
        bound[*from].push(json!({ "type": "arrow", "id": arrow_ids[k] }));
        if from != to {
            bound[*to].push(json!({ "type": "arrow", "id": arrow_ids[k] }));
        }
    }

    for (i, node) in nodes.iter().enumerate() {
        let p = &placed[i];
        let text_id = ids.next("t");
        let mut bound_here = bound[i].clone();
        bound_here.push(json!({ "type": "text", "id": text_id }));
        out.push(base(
            &mut ids,
            &node_ids[i],
            node.shape.kind(),
            (p.x, p.y, p.w, p.h),
            json!({
                "roundness": match node.shape {
                    Shape::Rectangle => json!({ "type": 3 }),
                    Shape::Diamond => json!({ "type": 2 }),
                    Shape::Ellipse => Value::Null,
                },
                "boundElements": bound_here,
            }),
        ));
        let text = wrap(&node.label);
        out.push(text_element(
            &mut ids,
            &text_id,
            &text,
            (p.x, p.y, p.w, p.h),
            &node_ids[i],
        ));
    }

    for (k, (edge, (from, to))) in edges.iter().zip(&links).enumerate() {
        let (a, b) = anchors(&placed[*from], &placed[*to], direction);
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let label_id = edge.label.as_ref().map(|_| ids.next("l"));
        let bound_here: Vec<Value> = label_id
            .iter()
            .map(|l| json!({ "type": "text", "id": l }))
            .collect();
        out.push(base(
            &mut ids,
            &arrow_ids[k],
            "arrow",
            (a.0, a.1, dx.abs(), dy.abs()),
            json!({
                "roundness": { "type": 2 },
                "boundElements": bound_here,
                "points": [[0, 0], [dx, dy]],
                "lastCommittedPoint": null,
                "startBinding": { "elementId": node_ids[*from], "focus": 0, "gap": ARROW_GAP },
                "endBinding": { "elementId": node_ids[*to], "focus": 0, "gap": ARROW_GAP },
                "startArrowhead": null,
                "endArrowhead": "arrow",
                "elbowed": false,
            }),
        ));
        if let (Some(id), Some(label)) = (label_id, edge.label.as_ref()) {
            let text = wrap(label);
            let (w, h) = text_size(&text);
            let mid = (a.0 + dx / 2.0, a.1 + dy / 2.0);
            out.push(text_element(
                &mut ids,
                &id,
                &text,
                (mid.0 - w / 2.0, mid.1 - h / 2.0, w, h),
                &arrow_ids[k],
            ));
        }
    }

    let doc = json!({
        "type": "excalidraw",
        "version": 2,
        "source": "qorvii",
        "elements": out,
        "appState": { "viewBackgroundColor": "#ffffff", "gridSize": null },
        "files": {},
    });
    Ok(doc.to_string())
}

fn check(nodes: &[Node], edges: &[Edge]) -> AppResult<()> {
    let bad = |m: String| Err(AppError::Invalid(m));
    if nodes.is_empty() {
        return bad("A diagram needs at least one node".into());
    }
    if nodes.len() > MAX_NODES {
        return bad(format!("A diagram can have at most {MAX_NODES} nodes"));
    }
    if edges.len() > MAX_EDGES {
        return bad(format!("A diagram can have at most {MAX_EDGES} edges"));
    }
    let mut seen: HashMap<&str, ()> = HashMap::new();
    for n in nodes {
        if n.id.trim().is_empty() {
            return bad("Every node needs an id".into());
        }
        if seen.insert(n.id.as_str(), ()).is_some() {
            return bad(format!(
                "Two nodes share the id “{}”; ids must be unique",
                n.id
            ));
        }
        if n.label.trim().is_empty() {
            return bad(format!("Node “{}” has an empty label", n.id));
        }
        if n.label.chars().count() > LABEL_MAX {
            return bad(format!(
                "Node “{}”: a label can be at most {LABEL_MAX} characters",
                n.id
            ));
        }
    }
    for e in edges {
        for end in [&e.from, &e.to] {
            if !seen.contains_key(end.as_str()) {
                return bad(format!(
                    "An edge refers to “{end}”, which is not in nodes (edges use node ids)"
                ));
            }
        }
        if e.label
            .as_deref()
            .is_some_and(|l| l.chars().count() > LABEL_MAX)
        {
            return bad(format!(
                "An edge label can be at most {LABEL_MAX} characters"
            ));
        }
    }
    Ok(())
}

/// The layer (rank) of every node: the longest path to it from a node with
/// nothing pointing at it. Edges that close a cycle are skipped, so a loop
/// in the description can't make the layout spin.
fn layer_of(n: usize, links: &[(usize, usize)]) -> Vec<usize> {
    let mut out: Vec<Vec<usize>> = vec![Vec::new(); n];
    for &(a, b) in links {
        if a != b {
            out[a].push(b);
        }
    }
    // Depth-first from every node in input order; an edge to a node that is
    // still being visited is a back edge.
    let mut state = vec![0u8; n]; // 0 new, 1 visiting, 2 done
    let mut back: Vec<(usize, usize)> = Vec::new();
    for start in 0..n {
        if state[start] != 0 {
            continue;
        }
        let mut stack: Vec<(usize, usize)> = vec![(start, 0)];
        state[start] = 1;
        while let Some(&mut (v, ref mut i)) = stack.last_mut() {
            if let Some(&w) = out[v].get(*i) {
                *i += 1;
                match state[w] {
                    0 => {
                        state[w] = 1;
                        stack.push((w, 0));
                    }
                    1 => back.push((v, w)),
                    _ => {}
                }
            } else {
                state[v] = 2;
                stack.pop();
            }
        }
    }
    let mut preds: Vec<Vec<usize>> = vec![Vec::new(); n];
    for &(a, b) in links {
        if a != b && !back.contains(&(a, b)) {
            preds[b].push(a);
        }
    }
    // The graph without back edges is acyclic: memoized longest path.
    fn depth(v: usize, preds: &[Vec<usize>], memo: &mut [Option<usize>]) -> usize {
        if let Some(d) = memo[v] {
            return d;
        }
        let d = preds[v]
            .iter()
            .map(|&p| depth(p, preds, memo) + 1)
            .max()
            .unwrap_or(0);
        memo[v] = Some(d);
        d
    }
    let mut memo = vec![None; n];
    (0..n).map(|v| depth(v, &preds, &mut memo)).collect()
}

/// Nodes of each layer in left-to-right order: input order first, then one
/// pass that puts a node near the average spot of the nodes pointing at it,
/// which untangles most simple crossings.
#[allow(clippy::needless_range_loop)] // rows[l] is rebuilt while earlier rows are read
fn order_layers(n: usize, links: &[(usize, usize)], layers: &[usize]) -> Vec<Vec<usize>> {
    let count = layers.iter().max().map_or(0, |m| m + 1);
    let mut rows: Vec<Vec<usize>> = vec![Vec::new(); count];
    for v in 0..n {
        rows[layers[v]].push(v);
    }
    let mut pos = vec![0.0f64; n];
    for row in &rows {
        for (i, &v) in row.iter().enumerate() {
            pos[v] = i as f64;
        }
    }
    for l in 1..count {
        let mut keyed: Vec<(f64, usize)> = rows[l]
            .iter()
            .map(|&v| {
                let ps: Vec<f64> = links
                    .iter()
                    .filter(|&&(a, b)| b == v && layers[a] < l)
                    .map(|&(a, _)| pos[a])
                    .collect();
                let key = if ps.is_empty() {
                    pos[v]
                } else {
                    ps.iter().sum::<f64>() / ps.len() as f64
                };
                (key, v)
            })
            .collect();
        keyed.sort_by(|a, b| a.0.total_cmp(&b.0));
        rows[l] = keyed.into_iter().map(|(_, v)| v).collect();
        for (i, &v) in rows[l].iter().enumerate() {
            pos[v] = i as f64;
        }
    }
    rows
}

/// Greedy word wrap, so a long label becomes a few short lines.
fn wrap(label: &str) -> String {
    let mut lines: Vec<String> = Vec::new();
    for raw in label.lines() {
        let mut line = String::new();
        for word in raw.split_whitespace() {
            let extra = usize::from(!line.is_empty());
            if !line.is_empty() && line.chars().count() + extra + word.chars().count() > WRAP_AT {
                lines.push(std::mem::take(&mut line));
            }
            if !line.is_empty() {
                line.push(' ');
            }
            line.push_str(word);
        }
        lines.push(line);
    }
    lines.join("\n")
}

fn text_size(text: &str) -> (f64, f64) {
    let lines: Vec<&str> = text.lines().collect();
    let widest = lines.iter().map(|l| l.chars().count()).max().unwrap_or(1);
    (
        (widest as f64 * CHAR_W).max(10.0),
        lines.len().max(1) as f64 * FONT_SIZE * LINE_HEIGHT,
    )
}

fn node_size(label: &str, shape: Shape) -> (f64, f64) {
    let (tw, th) = text_size(&wrap(label));
    // A diamond and an ellipse need more room around the same text.
    let pad = match shape {
        Shape::Rectangle => 1.0,
        Shape::Ellipse => 1.35,
        Shape::Diamond => 1.9,
    };
    ((tw * pad + 40.0).max(120.0), (th * pad + 30.0).max(60.0))
}

/// Gives every node a position. Layers are centred on each other.
fn place(nodes: &[Node], rows: &[Vec<usize>], direction: Direction) -> Vec<Placed> {
    let sizes: Vec<(f64, f64)> = nodes.iter().map(|n| node_size(&n.label, n.shape)).collect();
    // `along` runs across a layer, `across` from one layer to the next.
    let along = |s: (f64, f64)| match direction {
        Direction::Down => s.0,
        Direction::Right => s.1,
    };
    let across = |s: (f64, f64)| match direction {
        Direction::Down => s.1,
        Direction::Right => s.0,
    };
    let spans: Vec<f64> = rows
        .iter()
        .map(|r| {
            r.iter().map(|&v| along(sizes[v])).sum::<f64>()
                + NODE_GAP * r.len().saturating_sub(1) as f64
        })
        .collect();
    let widest = spans.iter().cloned().fold(0.0, f64::max);
    let mut placed: Vec<Placed> = (0..nodes.len())
        .map(|_| Placed {
            x: 0.0,
            y: 0.0,
            w: 0.0,
            h: 0.0,
        })
        .collect();
    let mut offset = 0.0;
    for (l, row) in rows.iter().enumerate() {
        let thick = row.iter().map(|&v| across(sizes[v])).fold(0.0, f64::max);
        let mut cursor = (widest - spans[l]) / 2.0;
        for &v in row {
            let (w, h) = sizes[v];
            // Centre each node inside the layer's thickness.
            let shift = (thick - across(sizes[v])) / 2.0;
            let (x, y) = match direction {
                Direction::Down => (cursor, offset + shift),
                Direction::Right => (offset + shift, cursor),
            };
            placed[v] = Placed { x, y, w, h };
            cursor += along(sizes[v]) + NODE_GAP;
        }
        offset += thick + LAYER_GAP;
    }
    placed
}

/// Where an arrow starts and ends: the facing sides of the two boxes.
fn anchors(a: &Placed, b: &Placed, direction: Direction) -> ((f64, f64), (f64, f64)) {
    let centre = |p: &Placed| (p.x + p.w / 2.0, p.y + p.h / 2.0);
    let (ca, cb) = (centre(a), centre(b));
    match direction {
        Direction::Down => {
            if b.y > a.y + a.h {
                ((ca.0, a.y + a.h), (cb.0, b.y))
            } else if a.y > b.y + b.h {
                ((ca.0, a.y), (cb.0, b.y + b.h))
            } else if cb.0 >= ca.0 {
                ((a.x + a.w, ca.1), (b.x, cb.1))
            } else {
                ((a.x, ca.1), (b.x + b.w, cb.1))
            }
        }
        Direction::Right => {
            if b.x > a.x + a.w {
                ((a.x + a.w, ca.1), (b.x, cb.1))
            } else if a.x > b.x + b.w {
                ((a.x, ca.1), (b.x + b.w, cb.1))
            } else if cb.1 >= ca.1 {
                ((ca.0, a.y + a.h), (cb.0, b.y))
            } else {
                ((ca.0, a.y), (cb.0, b.y + b.h))
            }
        }
    }
}

/// Ids, seeds and fractional indexes, made the same way every time so a
/// description always gives the same scene.
struct Ids {
    n: u64,
    state: u64,
}

impl Ids {
    fn new() -> Self {
        Self {
            n: 0,
            state: 0x9E37_79B9_7F4A_7C15,
        }
    }

    fn next(&mut self, prefix: &str) -> String {
        self.n += 1;
        format!("{prefix}{}", self.n)
    }

    fn random(&mut self) -> u32 {
        // xorshift64*: plenty for the seeds Excalidraw wants.
        self.state ^= self.state >> 12;
        self.state ^= self.state << 25;
        self.state ^= self.state >> 27;
        (self.state.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 33) as u32
    }

    /// Fractional-index keys in order: "b00", "b01", … (base 62).
    fn index(&mut self) -> String {
        const DIGITS: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
        let i = self.n as usize;
        format!(
            "b{}{}",
            DIGITS[(i / 62) % 62] as char,
            DIGITS[i % 62] as char
        )
    }
}

/// The fields every Excalidraw element has, plus the ones in `extra`.
fn base(ids: &mut Ids, id: &str, kind: &str, rect: (f64, f64, f64, f64), extra: Value) -> Value {
    let mut v = json!({
        "id": id,
        "type": kind,
        "x": rect.0,
        "y": rect.1,
        "width": rect.2,
        "height": rect.3,
        "angle": 0,
        "strokeColor": "#1e1e1e",
        "backgroundColor": "transparent",
        "fillStyle": "solid",
        "strokeWidth": 2,
        "strokeStyle": "solid",
        "roughness": 1,
        "opacity": 100,
        "groupIds": [],
        "frameId": null,
        "index": ids.index(),
        "seed": ids.random(),
        "version": 1,
        "versionNonce": ids.random(),
        "isDeleted": false,
        "updated": 1,
        "link": null,
        "locked": false,
    });
    if let (Some(obj), Some(more)) = (v.as_object_mut(), extra.as_object()) {
        for (k, val) in more {
            obj.insert(k.clone(), val.clone());
        }
    }
    v
}

/// A text element bound to `container` (a box or an arrow), centred in `rect`.
fn text_element(
    ids: &mut Ids,
    id: &str,
    text: &str,
    rect: (f64, f64, f64, f64),
    container: &str,
) -> Value {
    let (w, h) = text_size(text);
    let x = rect.0 + (rect.2 - w) / 2.0;
    let y = rect.1 + (rect.3 - h) / 2.0;
    base(
        ids,
        id,
        "text",
        (x, y, w, h),
        json!({
            "text": text,
            "originalText": text,
            "fontSize": FONT_SIZE,
            "fontFamily": 5,
            "textAlign": "center",
            "verticalAlign": "middle",
            "containerId": container,
            "autoResize": true,
            "lineHeight": LINE_HEIGHT,
            "roundness": null,
            "boundElements": null,
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, label: &str) -> Node {
        Node {
            id: id.into(),
            label: label.into(),
            shape: Shape::Rectangle,
        }
    }

    fn edge(from: &str, to: &str, label: Option<&str>) -> Edge {
        Edge {
            from: from.into(),
            to: to.into(),
            label: label.map(Into::into),
        }
    }

    fn parse(nodes: &[Node], edges: &[Edge], d: Direction) -> Value {
        serde_json::from_str(&scene(nodes, edges, d).unwrap()).unwrap()
    }

    fn of_type<'a>(doc: &'a Value, t: &str) -> Vec<&'a Value> {
        doc["elements"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|e| e["type"] == t)
            .collect()
    }

    #[test]
    fn writes_boxes_with_bound_text_and_bound_arrows() {
        let doc = parse(
            &[node("a", "User"), node("b", "API")],
            &[edge("a", "b", Some("POST /login"))],
            Direction::Down,
        );
        assert_eq!(doc["type"], "excalidraw");
        let boxes = of_type(&doc, "rectangle");
        let arrows = of_type(&doc, "arrow");
        assert_eq!((boxes.len(), arrows.len()), (2, 1));
        // 2 box labels + 1 arrow label.
        assert_eq!(of_type(&doc, "text").len(), 3);

        let arrow = arrows[0];
        let (start, end) = (
            arrow["startBinding"]["elementId"].as_str().unwrap(),
            arrow["endBinding"]["elementId"].as_str().unwrap(),
        );
        assert_ne!(start, end);
        // Both boxes list the arrow, so it follows them when dragged.
        for b in &boxes {
            let list = b["boundElements"].as_array().unwrap();
            assert!(list.iter().any(|x| x["id"] == arrow["id"]));
        }
        assert!(boxes.iter().any(|b| b["id"] == start));
        assert!(boxes.iter().any(|b| b["id"] == end));
    }

    #[test]
    fn every_text_points_at_an_element_that_points_back() {
        let doc = parse(
            &[node("a", "A"), node("b", "B"), node("c", "C")],
            &[edge("a", "b", Some("x")), edge("b", "c", None)],
            Direction::Right,
        );
        let all = doc["elements"].as_array().unwrap();
        for t in of_type(&doc, "text") {
            let owner = all.iter().find(|e| e["id"] == t["containerId"]).unwrap();
            let list = owner["boundElements"].as_array().unwrap();
            assert!(
                list.iter()
                    .any(|x| x["id"] == t["id"] && x["type"] == "text")
            );
        }
        // Ids are unique across the scene.
        let mut ids: Vec<&str> = all.iter().map(|e| e["id"].as_str().unwrap()).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), all.len());
    }

    #[test]
    fn layers_follow_the_edges_down_the_page() {
        let doc = parse(
            &[node("a", "A"), node("b", "B"), node("c", "C")],
            &[
                edge("a", "b", None),
                edge("b", "c", None),
                edge("a", "c", None),
            ],
            Direction::Down,
        );
        let y = |label: &str| {
            let t = of_type(&doc, "text")
                .into_iter()
                .find(|t| t["text"] == label)
                .unwrap();
            t["y"].as_f64().unwrap()
        };
        assert!(y("A") < y("B") && y("B") < y("C"));
    }

    #[test]
    fn right_direction_runs_left_to_right() {
        let doc = parse(
            &[node("a", "A"), node("b", "B")],
            &[edge("a", "b", None)],
            Direction::Right,
        );
        let x = |label: &str| {
            of_type(&doc, "text")
                .into_iter()
                .find(|t| t["text"] == label)
                .unwrap()["x"]
                .as_f64()
                .unwrap()
        };
        assert!(x("A") < x("B"));
    }

    #[test]
    fn a_cycle_and_a_self_loop_still_lay_out() {
        let doc = parse(
            &[node("a", "A"), node("b", "B")],
            &[
                edge("a", "b", None),
                edge("b", "a", None),
                edge("a", "a", None),
            ],
            Direction::Down,
        );
        assert_eq!(of_type(&doc, "arrow").len(), 3);
        assert_eq!(of_type(&doc, "rectangle").len(), 2);
    }

    #[test]
    fn siblings_share_a_layer_without_overlapping() {
        let doc = parse(
            &[node("r", "Root"), node("a", "Left"), node("b", "Right")],
            &[edge("r", "a", None), edge("r", "b", None)],
            Direction::Down,
        );
        let boxes = of_type(&doc, "rectangle");
        let rects: Vec<(f64, f64, f64)> = boxes
            .iter()
            .map(|b| {
                (
                    b["x"].as_f64().unwrap(),
                    b["y"].as_f64().unwrap(),
                    b["width"].as_f64().unwrap(),
                )
            })
            .collect();
        let (a, b) = (rects[1], rects[2]);
        assert_eq!(a.1, b.1);
        assert!(a.0 + a.2 < b.0 || b.0 + b.2 < a.0);
    }

    #[test]
    fn long_labels_wrap_and_other_shapes_work() {
        let mut n = node("a", "A rather long label that should wrap onto lines");
        n.shape = Shape::Diamond;
        let doc = parse(&[n], &[], Direction::Down);
        let t = of_type(&doc, "text")[0];
        assert!(t["text"].as_str().unwrap().contains('\n'));
        assert_eq!(of_type(&doc, "diamond").len(), 1);
    }

    #[test]
    fn the_same_input_gives_the_same_scene() {
        let n = [node("a", "A"), node("b", "B")];
        let e = [edge("a", "b", Some("go"))];
        assert_eq!(
            scene(&n, &e, Direction::Down).unwrap(),
            scene(&n, &e, Direction::Down).unwrap()
        );
    }

    #[test]
    fn rejects_input_the_model_can_fix() {
        let dup = scene(&[node("a", "A"), node("a", "B")], &[], Direction::Down);
        assert!(dup.unwrap_err().to_string().contains("unique"));
        let dangling = scene(
            &[node("a", "A")],
            &[edge("a", "zzz", None)],
            Direction::Down,
        );
        assert!(dangling.unwrap_err().to_string().contains("zzz"));
        assert!(scene(&[], &[], Direction::Down).is_err());
        assert!(scene(&[node("a", "  ")], &[], Direction::Down).is_err());
    }
}
