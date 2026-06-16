import datetime
import logging
from flask import Flask, jsonify, render_template, request
import requests
import feedparser
from bs4 import BeautifulSoup

app = Flask(__name__)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": None,
    "last_updated": None
}
CACHE_DURATION = datetime.timedelta(minutes=10)

def parse_entry(entry):
    """
    Parses a feed entry summary into structured updates.
    """
    soup = BeautifulSoup(entry.summary, 'html.parser')
    updates = []
    current_update = None
    
    for element in soup.contents:
        if not element.name:
            if not str(element).strip():
                continue
                
        if element.name == 'h3':
            if current_update:
                updates.append(current_update)
            current_update = {
                "type": element.get_text().strip(),
                "html_parts": [],
                "text_parts": []
            }
        else:
            if current_update is None:
                current_update = {
                    "type": "Update",
                    "html_parts": [],
                    "text_parts": []
                }
            if element.name:
                current_update["html_parts"].append(str(element))
                current_update["text_parts"].append(element.get_text())
            else:
                text = str(element).strip()
                if text:
                    current_update["html_parts"].append(text)
                    current_update["text_parts"].append(text)
                    
    if current_update:
        updates.append(current_update)
        
    structured_updates = []
    for u in updates:
        html_content = "".join(u["html_parts"])
        text_content = " ".join(u["text_parts"]).strip()
        
        # Clean up double-whitespaces and clean the text content
        text_content = " ".join(text_content.split())
        
        structured_updates.append({
            "type": u["type"],
            "html": html_content,
            "text": text_content
        })
        
    return structured_updates

def get_release_notes(force_refresh=False):
    """
    Fetches release notes from the feed, using cache if available and fresh.
    """
    now = datetime.datetime.now()
    if not force_refresh and cache["data"] and cache["last_updated"] and (now - cache["last_updated"] < CACHE_DURATION):
        logger.info("Serving release notes from cache")
        return cache["data"], False

    logger.info("Fetching fresh release notes from feed")
    try:
        headers = {
            "User-Agent": "BigQueryReleaseNotesReader/1.0 (Flask Application)"
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        feed = feedparser.parse(response.content)
        
        entries = []
        for entry in feed.entries:
            # Parse date and links
            date_str = entry.get("updated", entry.get("published", ""))
            title = entry.title
            link = entry.link
            
            updates = parse_entry(entry)
            
            entries.append({
                "id": entry.id if hasattr(entry, 'id') else link,
                "date": title,
                "iso_date": date_str,
                "link": link,
                "updates": updates
            })
            
        cache["data"] = entries
        cache["last_updated"] = now
        return entries, True
    except Exception as e:
        logger.error(f"Error fetching release notes: {e}")
        # If fetch fails but we have cached data, fall back to it
        if cache["data"]:
            logger.warning("Fetch failed, falling back to expired cache")
            return cache["data"], False
        raise e

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/releases")
def api_releases():
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    try:
        entries, is_fresh = get_release_notes(force_refresh=force_refresh)
        return jsonify({
            "success": True,
            "entries": entries,
            "fresh": is_fresh,
            "last_updated": cache["last_updated"].isoformat() if cache["last_updated"] else None
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
