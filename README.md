# BigQuery Release Notes Reader

A lightweight web application built with Python Flask that fetches, parses, caches, and beautifully displays the official Google BigQuery release notes.

## Features

- **Real-time Feed Parsing**: Automatically fetches and parses Google's official BigQuery release notes XML feed (`https://docs.cloud.google.com/feeds/bigquery-release-notes.xml`).
- **Structured Content**: Uses `BeautifulSoup4` and `feedparser` to extract and structure entries by update type (e.g., Feature, Changed, Fixed, etc.).
- **Smart In-Memory Caching**: Caches feed content for 10 minutes to minimize network requests and speed up response times. Includes fallback mechanisms if the upstream feed is temporarily unavailable.
- **REST API Endpoint**: Serves structured release note entries via `/api/releases` with support for forced updates using query parameters.
- **Clean UI**: Responsive web interface showing categorized and parsed release notes.

## Project Structure

```text
bq-release-notes/
├── app.py              # Main Flask application and parser logic
├── static/
│   ├── css/
│   │   └── style.css   # Main stylesheet for the frontend UI
│   └── js/
│       └── app.js      # Frontend interaction and API rendering logic
├── templates/
│   └── index.html      # Main HTML template
└── venv/               # Python virtual environment (ignored in git)
```

## Getting Started

### Prerequisites

- Python 3.8 or higher

### Installation

1. Clone or copy this repository to your local machine:
   ```bash
   cd bq-release-notes
   ```

2. Create and activate a Python virtual environment:
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   ```

3. Install the required dependencies:
   ```bash
   pip install flask requests feedparser beautifulsoup4
   ```

### Running the Application

Start the Flask development server:
```bash
python app.py
```

The application will be running at `http://127.0.0.1:5000/`.

## API Documentation

### Get Release Notes

Retrieve the parsed and cached release notes.

- **Endpoint**: `/api/releases`
- **Method**: `GET`
- **Query Parameters**:
  - `refresh` (optional): Set to `true` to bypass the cache and force a new fetch from the upstream feed. (e.g., `/api/releases?refresh=true`)
- **Response Format**:
  ```json
  {
    "success": true,
    "entries": [
      {
        "id": "entry-unique-id",
        "date": "June 15, 2026",
        "iso_date": "2026-06-15T12:00:00Z",
        "link": "https://cloud.google.com/bigquery/docs/release-notes#June_15_2026",
        "updates": [
          {
            "type": "Feature",
            "html": "<p>A new feature description...</p>",
            "text": "A new feature description..."
          }
        ]
      }
    ],
    "fresh": true,
    "last_updated": "2026-06-16T14:30:00.000000"
  }
  ```
