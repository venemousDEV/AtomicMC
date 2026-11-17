//! Helpers that keep high-frequency progress events manageable.

use std::time::{Duration, Instant};

/// A batch of downloaded bytes ready to send to the frontend.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ByteProgress {
    /// Number of bytes received since the previous batch.
    pub chunk: usize,
    /// Total number of bytes expected, when the server reports it.
    pub total: Option<u64>,
}

/// Collects byte chunks and emits them at a fixed maximum rate.
///
/// The updater reports every network chunk. This helper adds those chunks
/// together, so no downloaded byte is lost while the number of frontend
/// events stays small.
#[derive(Debug)]
pub struct ThrottledBytes {
    pending: usize,
    total: Option<u64>,
    last_emit: Instant,
    interval: Duration,
}

impl ThrottledBytes {
    /// Creates a byte progress throttle with the given event interval.
    pub fn new(interval: Duration) -> Self {
        Self {
            pending: 0,
            total: None,
            last_emit: Instant::now(),
            interval,
        }
    }

    /// Adds a chunk and returns a batch when the event interval has elapsed.
    pub fn add(&mut self, chunk: usize, total: Option<u64>, now: Instant) -> Option<ByteProgress> {
        self.pending = self.pending.saturating_add(chunk);
        if total.is_some() {
            self.total = total;
        }
        if now.duration_since(self.last_emit) < self.interval {
            return None;
        }
        self.take_pending(now)
    }

    /// Returns any bytes that have not been sent yet.
    pub fn flush(&mut self, now: Instant) -> Option<ByteProgress> {
        self.take_pending(now)
    }

    /// Takes the pending byte count and resets the event timer.
    fn take_pending(&mut self, now: Instant) -> Option<ByteProgress> {
        if self.pending == 0 {
            return None;
        }
        let chunk = self.pending;
        self.pending = 0;
        self.last_emit = now;
        Some(ByteProgress {
            chunk,
            total: self.total,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunks_are_added_together_without_losing_bytes() {
        let now = Instant::now();
        let mut progress = ThrottledBytes::new(Duration::from_millis(100));

        assert_eq!(progress.add(10, Some(100), now), None);
        assert_eq!(progress.add(20, Some(100), now), None);

        let batch = progress
            .add(30, Some(100), now + Duration::from_millis(101))
            .expect("the batch should be ready");
        assert_eq!(batch.chunk, 60);
        assert_eq!(batch.total, Some(100));
    }

    #[test]
    fn pending_bytes_are_flushed_at_the_end() {
        let now = Instant::now();
        let mut progress = ThrottledBytes::new(Duration::from_millis(100));
        assert_eq!(progress.add(12, None, now), None);

        let batch = progress
            .flush(now)
            .expect("pending bytes should be flushed");
        assert_eq!(batch.chunk, 12);
        assert_eq!(batch.total, None);
    }
}
