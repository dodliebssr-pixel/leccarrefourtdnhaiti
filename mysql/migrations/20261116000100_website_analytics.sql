CREATE TABLE IF NOT EXISTS analytics_visitors (
  visitor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  first_seen_at DATETIME(3) NOT NULL,
  last_seen_at DATETIME(3) NOT NULL,
  PRIMARY KEY (visitor_id),
  KEY analytics_visitors_first_seen_at_idx (first_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_sessions (
  session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  visitor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  started_at DATETIME(3) NOT NULL,
  last_seen_at DATETIME(3) NOT NULL,
  duration_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  device_type VARCHAR(16) NOT NULL,
  browser VARCHAR(80) NOT NULL,
  operating_system VARCHAR(80) NOT NULL,
  country VARCHAR(100) NULL,
  city VARCHAR(100) NULL,
  traffic_source VARCHAR(16) NOT NULL,
  PRIMARY KEY (session_id),
  KEY analytics_sessions_started_at_idx (started_at),
  KEY analytics_sessions_last_seen_at_idx (last_seen_at),
  KEY analytics_sessions_visitor_started_idx (visitor_id, started_at),
  KEY analytics_sessions_country_idx (country),
  KEY analytics_sessions_device_idx (device_type),
  KEY analytics_sessions_source_idx (traffic_source),
  CONSTRAINT analytics_sessions_visitor_fk
    FOREIGN KEY (visitor_id) REFERENCES analytics_visitors (visitor_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_page_views (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(2048) NOT NULL,
  viewed_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY analytics_page_views_viewed_at_idx (viewed_at),
  KEY analytics_page_views_path_viewed_idx (path(191), viewed_at),
  KEY analytics_page_views_session_idx (session_id),
  CONSTRAINT analytics_page_views_session_fk
    FOREIGN KEY (session_id) REFERENCES analytics_sessions (session_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
