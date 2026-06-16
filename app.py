import re
import xml.etree.ElementTree as ET
import requests
from flask import Flask, jsonify, render_template, send_from_directory
import time

app = Flask(__name__, static_folder='static', template_folder='templates')

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    'data': None,
    'expiry': 0
}
CACHE_DURATION = 600  # 10 minutes

def parse_release_content(html_content):
    """
    Parses the CDATA HTML content to extract individual release items
    grouped by their headers (e.g., Feature, Issue, Deprecation).
    """
    if not html_content:
        return []
        
    # Split content by <h3> headers
    parts = re.split(r'<h3>(.*?)</h3>', html_content)
    items = []
    
    # If there are no <h3> headers, treat the entire content as General
    if len(parts) <= 1:
        items.append({
            'type': 'General',
            'content': html_content.strip()
        })
        return items
        
    # Iterate through split sections
    # parts[0] is everything before the first <h3>
    for i in range(1, len(parts), 2):
        item_type = parts[i].strip()
        item_body = parts[i+1].strip() if i+1 < len(parts) else ""
        items.append({
            'type': item_type,
            'content': item_body
        })
        
    return items

def fetch_and_parse_feed():
    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        feed_title = root.find('atom:title', ns)
        feed_title_text = feed_title.text if feed_title is not None else "BigQuery Release Notes"
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns)
            date_str = title.text if title is not None else "Unknown Date"
            
            updated = entry.find('atom:updated', ns)
            updated_str = updated.text if updated is not None else ""
            
            link = entry.find('atom:link[@rel="alternate"]', ns)
            link_href = link.attrib.get('href') if link is not None else ""
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ""
            
            # Parse individual items in the content
            parsed_items = parse_release_content(content_html)
            
            entries.append({
                'date': date_str,
                'updated': updated_str,
                'link': link_href,
                'items': parsed_items,
                'raw_content': content_html
            })
            
        return {
            'success': True,
            'title': feed_title_text,
            'entries': entries,
            'source': FEED_URL,
            'fetched_at': time.time()
        }
    except Exception as e:
        print(f"Error fetching or parsing feed: {e}")
        return {
            'success': False,
            'error': str(e),
            'entries': []
        }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    now = time.time()
    
    # Check cache
    if cache['data'] and cache['expiry'] > now:
        return jsonify(cache['data'])
        
    # Fetch new data
    data = fetch_and_parse_feed()
    if data['success']:
        cache['data'] = data
        cache['expiry'] = now + CACHE_DURATION
        return jsonify(data)
    else:
        # If fetch fails but we have cached data, return cached data
        if cache['data']:
            return jsonify(cache['data'])
        return jsonify(data), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
