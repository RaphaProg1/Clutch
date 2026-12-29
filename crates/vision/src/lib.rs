//! Low-rate luminance measurements. Scores describe visual evidence, not game state.
use serde::Serialize;
pub const PIXELS: usize = 96 * 54;
pub const STEP_MS: i64 = 250;
#[derive(Debug, Serialize)]
pub struct Event {
    pub ms: i64,
    pub kind: &'static str,
    /// Heuristic confidence: fraction of pixels supporting the observation.
    pub score: f64,
}
#[derive(Default)]
pub struct Detector {
    previous: Option<Box<[u8; PIXELS]>>,
    dark: usize,
    min_dark: f64,
    frame: i64,
    last_cut: Option<i64>,
}
impl Detector {
    pub fn push(&mut self, image: &[u8; PIXELS]) -> Option<Event> {
        let ms = self.frame * STEP_MS;
        self.frame += 1;
        let black = image.iter().filter(|&&v| v < 22).count() as f64 / PIXELS as f64;
        let old = self.previous.replace(Box::new(*image));
        if black >= 0.97 {
            self.min_dark = if self.dark == 0 {
                black
            } else {
                self.min_dark.min(black)
            };
            self.dark += 1;
            return (self.dark == 3).then_some(Event {
                ms: ms - STEP_MS * 2,
                kind: "dark",
                score: self.min_dark,
            });
        }
        if std::mem::take(&mut self.dark) > 0 {
            return None;
        }
        let old = old?;
        let change = image
            .iter()
            .zip(old.iter())
            .map(|(a, b)| a.abs_diff(*b) as u64)
            .sum::<u64>() as f64
            / (PIXELS as f64 * 255.);
        if change >= 0.4 && self.last_cut.is_none_or(|t| ms - t >= 1500) {
            self.last_cut = Some(ms);
            return Some(Event {
                ms,
                kind: "change",
                score: image
                    .iter()
                    .zip(old.iter())
                    .filter(|(a, b)| a.abs_diff(**b) >= 102)
                    .count() as f64
                    / PIXELS as f64,
            });
        }
        None
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn darkness_requires_three_samples() {
        let mut d = Detector::default();
        for v in [200, 0, 0, 100, 0, 0] {
            assert!(d.push(&[v; PIXELS]).is_none())
        }
        let e = d.push(&[0; PIXELS]).unwrap();
        assert_eq!((e.kind, e.ms, e.score), ("dark", 1000, 1.));
        assert!(d.push(&[0; PIXELS]).is_none());
    }
    #[test]
    fn changes_have_cooldown() {
        let mut d = Detector::default();
        assert!(d.push(&[80; PIXELS]).is_none());
        assert_eq!(d.push(&[255; PIXELS]).unwrap().ms, 250);
        assert!(d.push(&[80; PIXELS]).is_none())
    }
    #[test]
    fn confidence_is_pixel_support() {
        let mut d = Detector::default();
        d.push(&[25; PIXELS]);
        let mut image = [25; PIXELS];
        image[..PIXELS / 2].fill(255);
        assert_eq!(d.push(&image).unwrap().score, 0.5)
    }
    #[test]
    fn static_frames_are_silent() {
        let mut d = Detector::default();
        for _ in 0..200 {
            assert!(d.push(&[90; PIXELS]).is_none())
        }
    }
}
