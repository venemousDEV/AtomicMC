//! Small in-memory cache for remote metadata.
//!
//! Metadata such as Modrinth project details and loader version lists does
//! not need to be downloaded again every time a dialog opens. This cache
//! keeps a bounded number of values for a short time. The disk caches in the
//! `meta` folder are still used for larger, longer-lived metadata.

use std::collections::HashMap;
use std::hash::Hash;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// One cached value and the time when it expires.
struct CacheEntry<V> {
    value: V,
    expires_at: Instant,
}

/// A bounded, thread-safe cache whose entries expire after a fixed time.
pub struct TtlCache<K, V> {
    entries: Mutex<HashMap<K, CacheEntry<V>>>,
    ttl: Duration,
    max_entries: usize,
}

impl<K, V> TtlCache<K, V>
where
    K: Eq + Hash + Clone,
    V: Clone,
{
    /// Creates a cache with the given entry lifetime and maximum size.
    pub fn new(ttl: Duration, max_entries: usize) -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
            ttl,
            max_entries: max_entries.max(1),
        }
    }

    /// Returns a cached value when it exists and has not expired.
    pub fn get(&self, key: &K) -> Option<V> {
        let mut entries = self.lock();
        let now = Instant::now();
        let entry = entries.get(key)?;
        if entry.expires_at <= now {
            entries.remove(key);
            return None;
        }
        Some(entry.value.clone())
    }

    /// Stores a value and gives it a fresh lifetime.
    pub fn insert(&self, key: K, value: V) {
        let mut entries = self.lock();
        let now = Instant::now();
        entries.retain(|_, entry| entry.expires_at > now);

        if !entries.contains_key(&key) && entries.len() >= self.max_entries {
            // HashMap does not promise an iteration order, so this evicts an
            // arbitrary old entry. The cache stays bounded, which is what
            // matters for memory use.
            if let Some(oldest) = entries.keys().next().cloned() {
                entries.remove(&oldest);
            }
        }
        entries.insert(
            key,
            CacheEntry {
                value,
                expires_at: now + self.ttl,
            },
        );
    }

    /// Removes one value from the cache.
    pub fn remove(&self, key: &K) {
        self.lock().remove(key);
    }

    /// Locks the entries while recovering from a poisoned mutex.
    fn lock(&self) -> MutexGuard<'_, HashMap<K, CacheEntry<V>>> {
        self.entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_cached_values_until_they_expire() {
        let cache: TtlCache<String, String> = TtlCache::new(Duration::from_secs(60), 10);
        cache.insert("one".to_string(), "first".to_string());

        assert_eq!(cache.get(&"one".to_string()), Some("first".to_string()));
        assert_eq!(cache.get(&"missing".to_string()), None);
    }

    #[test]
    fn expired_values_are_not_returned() {
        let cache: TtlCache<String, String> = TtlCache::new(Duration::ZERO, 10);
        cache.insert("one".to_string(), "first".to_string());

        assert_eq!(cache.get(&"one".to_string()), None);
    }

    #[test]
    fn cache_size_stays_bounded() {
        let cache: TtlCache<u32, u32> = TtlCache::new(Duration::from_secs(60), 2);
        cache.insert(1, 10);
        cache.insert(2, 20);
        cache.insert(3, 30);

        let remaining = cache.lock().len();
        assert!(remaining <= 2, "the cache should not grow past its limit");
    }
}
