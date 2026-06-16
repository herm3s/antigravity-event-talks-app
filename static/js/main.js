document.addEventListener('DOMContentLoaded', () => {
    // State Variables
    let allEntries = [];
    let currentFilter = 'all'; // 'all', 'Feature', 'Issue', 'Deprecation'
    let searchQuery = '';

    // DOM Elements
    const timelineContainer = document.getElementById('feed-timeline');
    const loadingSkeleton = document.getElementById('feed-loading');
    const emptyState = document.getElementById('feed-empty');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const refreshBtn = document.getElementById('refresh-btn');
    const resetFiltersBtn = document.getElementById('reset-filters-btn');
    const lastUpdatedSpan = document.getElementById('feed-last-updated');
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // Modal Elements
    const composerModal = document.getElementById('composer-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const postTweetBtn = document.getElementById('post-tweet-btn');
    const composerTextarea = document.getElementById('composer-textarea');
    const charCounter = document.getElementById('char-counter');
    let activeTweetUrl = '';

    // Nav Buttons
    const navItems = {
        all: document.getElementById('nav-all'),
        Feature: document.getElementById('nav-features'),
        Issue: document.getElementById('nav-issues'),
        Deprecation: document.getElementById('nav-deprecations')
    };

    // Stats Elements
    const statTotal = document.querySelector('#stat-total .stat-value');
    const statFeatures = document.querySelector('#stat-features .stat-value');
    const statIssues = document.querySelector('#stat-issues .stat-value');
    const statDeprecations = document.querySelector('#stat-deprecations .stat-value');

    // Theme Elements
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    const body = document.body;

    // Initialize Theme
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);

    // Initialize App - Load Data
    fetchReleaseNotes();

    // Event Listeners
    themeToggleBtn.addEventListener('click', toggleTheme);
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    resetFiltersBtn.addEventListener('click', resetFilters);
    clearSearchBtn.addEventListener('click', clearSearch);

    // Modal Event Listeners
    closeModalBtn.addEventListener('click', closeComposerModal);
    
    // Close modal on clicking outside the card
    composerModal.addEventListener('click', (e) => {
        if (e.target === composerModal) {
            closeComposerModal();
        }
    });

    composerTextarea.addEventListener('input', updateCharCount);
    postTweetBtn.addEventListener('click', postTweet);

    // Search Input handler with Debounce
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchQuery = e.target.value.toLowerCase().trim();
        
        // Show/hide clear search button
        if (searchQuery.length > 0) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }

        searchTimeout = setTimeout(() => {
            renderFeed();
        }, 200);
    });

    // Sidebar navigation filter clicks
    Object.keys(navItems).forEach(filterKey => {
        navItems[filterKey].addEventListener('click', () => {
            // Update active class on nav
            Object.values(navItems).forEach(item => item.classList.remove('active'));
            navItems[filterKey].classList.add('active');

            // Apply filter
            currentFilter = filterKey;
            renderFeed();
        });
    });

    /* ==========================================================================
       DATA FETCHING
       ========================================================================== */
    async function fetchReleaseNotes() {
        showLoader(true);
        refreshBtn.classList.add('spinning');
        
        try {
            const response = await fetch('/api/release-notes');
            if (!response.ok) {
                throw new Error(`Server returned status ${response.status}`);
            }
            const data = await response.json();
            
            if (data.success) {
                allEntries = data.entries;
                calculateStats();
                renderFeed();
                updateLastUpdatedTime(data.fetched_at);
            } else {
                showToast("Failed to fetch release notes: " + data.error);
                showEmptyState(true);
            }
        } catch (error) {
            console.error("Fetch error:", error);
            showToast("Network error: Could not sync release notes.");
            showEmptyState(true);
        } finally {
            showLoader(false);
            refreshBtn.classList.remove('spinning');
        }
    }

    /* ==========================================================================
       STATS COMPUTATION
       ========================================================================== */
    function calculateStats() {
        let featureCount = 0;
        let issueCount = 0;
        let deprecationCount = 0;

        allEntries.forEach(entry => {
            entry.items.forEach(item => {
                const type = item.type.toLowerCase();
                if (type.includes('feature')) featureCount++;
                else if (type.includes('issue')) issueCount++;
                else if (type.includes('deprecat')) deprecationCount++;
            });
        });

        // Set Stats values
        statTotal.textContent = allEntries.length;
        statFeatures.textContent = featureCount;
        statIssues.textContent = issueCount;
        statDeprecations.textContent = deprecationCount;
    }

    /* ==========================================================================
       FEED RENDERING
       ========================================================================== */
    function renderFeed() {
        timelineContainer.innerHTML = '';
        
        // Filter and Search the entries
        const filteredEntries = allEntries.map(entry => {
            // Filter the items within the entry
            const matchingItems = entry.items.filter(item => {
                // Type Filter
                const matchesType = (currentFilter === 'all') || 
                                    (currentFilter === 'Feature' && item.type.toLowerCase().includes('feature')) ||
                                    (currentFilter === 'Issue' && item.type.toLowerCase().includes('issue')) ||
                                    (currentFilter === 'Deprecation' && item.type.toLowerCase().includes('deprecat'));
                
                // Search Text Filter
                const matchesSearch = !searchQuery || 
                                      item.content.toLowerCase().includes(searchQuery) ||
                                      item.type.toLowerCase().includes(searchQuery) ||
                                      entry.date.toLowerCase().includes(searchQuery);
                                      
                return matchesType && matchesSearch;
            });

            return {
                ...entry,
                items: matchingItems
            };
        }).filter(entry => entry.items.length > 0); // Keep entries that have matching items

        // Handle Empty State
        if (filteredEntries.length === 0) {
            showEmptyState(true);
            timelineContainer.style.display = 'none';
            return;
        }

        showEmptyState(false);
        timelineContainer.style.display = 'flex';

        // Render matching entries
        filteredEntries.forEach(entry => {
            const cardEl = document.createElement('div');
            cardEl.className = 'timeline-group';
            
            // Generate items HTML
            const itemsHTML = entry.items.map(item => {
                const badgeClass = getBadgeClass(item.type);
                const badgeIcon = getBadgeIcon(item.type);
                const tweetText = getTweetText(item.type, entry.date, item.content);
                const tweetUrl = encodeURIComponent(entry.link);
                return `
                    <div class="release-item">
                        <div class="release-item-header">
                            <span class="badge ${badgeClass}">
                                <i data-lucide="${badgeIcon}"></i>
                                ${item.type}
                            </span>
                            <button class="btn-tweet" data-text="${tweetText}" data-url="${tweetUrl}" title="Tweet this update">
                                <i data-lucide="twitter"></i>
                                <span>Tweet</span>
                            </button>
                        </div>
                        <div class="release-item-content">
                            ${item.content}
                        </div>
                    </div>
                `;
            }).join('');

            cardEl.innerHTML = `
                <div class="timeline-dot"></div>
                <article class="timeline-card">
                    <div class="card-header">
                        <div class="card-title-group">
                            <i data-lucide="calendar"></i>
                            <h3 class="card-date">${entry.date}</h3>
                        </div>
                        <div class="card-actions">
                            <button class="btn-card-action btn-copy" data-link="${entry.link}" title="Copy Link to Date">
                                <i data-lucide="copy"></i>
                            </button>
                            <a href="${entry.link}" target="_blank" rel="noopener noreferrer" class="btn-card-action" title="Open in Google Docs">
                                <i data-lucide="external-link"></i>
                            </a>
                        </div>
                    </div>
                    <div class="card-items-list">
                        ${itemsHTML}
                    </div>
                </article>
            `;
            
            timelineContainer.appendChild(cardEl);
        });

        // Initialize Lucide icons on newly created items
        lucide.createIcons();

        // Attach Copy Handlers
        document.querySelectorAll('.btn-copy').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const btnEl = e.currentTarget;
                const link = btnEl.getAttribute('data-link');
                
                navigator.clipboard.writeText(link).then(() => {
                    showToast("Copied release note link to clipboard!");
                    
                    // Visual feedback
                    const icon = btnEl.querySelector('i');
                    btnEl.innerHTML = '<i data-lucide="check" style="color: var(--color-feature)"></i>';
                    lucide.createIcons();
                    setTimeout(() => {
                        btnEl.innerHTML = '<i data-lucide="copy"></i>';
                        lucide.createIcons();
                    }, 1500);
                }).catch(err => {
                    console.error("Could not copy:", err);
                    showToast("Failed to copy link.");
                });
            });
        });

        // Attach Tweet Handlers
        document.querySelectorAll('.btn-tweet').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const btnEl = e.currentTarget;
                const text = btnEl.getAttribute('data-text');
                const url = btnEl.getAttribute('data-url');
                
                openComposerModal(text, decodeURIComponent(url));
            });
        });
    }

    /* ==========================================================================
       HELPERS & STATE MANIPULATION
       ========================================================================== */
    function getBadgeClass(type) {
        const t = type.toLowerCase();
        if (t.includes('feature')) return 'feature';
        if (t.includes('issue')) return 'issue';
        if (t.includes('deprecat')) return 'deprecation';
        return 'general';
    }

    function getBadgeIcon(type) {
        const t = type.toLowerCase();
        if (t.includes('feature')) return 'sparkles';
        if (t.includes('issue')) return 'alert-circle';
        if (t.includes('deprecat')) return 'alert-triangle';
        return 'info';
    }

    function stripHtml(html) {
        let tempDiv = document.createElement("div");
        tempDiv.innerHTML = html;
        let text = tempDiv.textContent || tempDiv.innerText || "";
        return text.trim();
    }

    function getTweetText(type, date, contentHtml) {
        let plainText = stripHtml(contentHtml);
        // Normalize whitespace and remove newlines for clean tweet formatting
        plainText = plainText.replace(/\s+/g, ' ');
        let baseText = `BigQuery [${type}] (${date}): ${plainText}`;
        let hashtag = "\n#BigQuery #GoogleCloud";
        let maxLength = 280 - hashtag.length - 24; // 24 characters for URL space
        
        if (baseText.length > maxLength) {
            baseText = baseText.substring(0, maxLength - 3) + "...";
        }
        return encodeURIComponent(baseText + hashtag);
    }

    function showLoader(show) {
        loadingSkeleton.style.display = show ? 'flex' : 'none';
        if (show) {
            timelineContainer.style.display = 'none';
            emptyState.style.display = 'none';
        }
    }

    function showEmptyState(show) {
        emptyState.style.display = show ? 'flex' : 'none';
        if (show) {
            timelineContainer.style.display = 'none';
        }
    }

    function resetFilters() {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        currentFilter = 'all';
        
        Object.values(navItems).forEach(item => item.classList.remove('active'));
        navItems.all.classList.add('active');
        
        renderFeed();
    }

    function clearSearch() {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        renderFeed();
    }

    function updateLastUpdatedTime(timestamp) {
        if (!timestamp) return;
        const date = new Date(timestamp * 1000);
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        lastUpdatedSpan.textContent = `Sync completed at ${hours}:${minutes}`;
    }

    /* ==========================================================================
       THEME MANAGEMENT
       ========================================================================== */
    function setTheme(theme) {
        if (theme === 'light') {
            body.classList.remove('dark-theme');
            body.classList.add('light-theme');
        } else {
            body.classList.remove('light-theme');
            body.classList.add('dark-theme');
        }
        localStorage.setItem('theme', theme);
    }

    function toggleTheme() {
        const currentTheme = body.classList.contains('dark-theme') ? 'light' : 'dark';
        setTheme(currentTheme);
    }

    /* ==========================================================================
       TOAST NOTIFICATION
       ========================================================================== */
    function showToast(message) {
        toastMessage.textContent = message;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }

    /* ==========================================================================
       TWITTER COMPOSER MODAL LOGIC
       ========================================================================== */
    function openComposerModal(encodedText, url) {
        activeTweetUrl = url;
        // Pre-fill composer textarea with decoded text
        composerTextarea.value = decodeURIComponent(encodedText);
        updateCharCount();
        composerModal.style.display = 'flex';
        composerTextarea.focus();
    }

    function closeComposerModal() {
        composerModal.style.display = 'none';
        activeTweetUrl = '';
    }

    function updateCharCount() {
        const len = composerTextarea.value.length;
        charCounter.textContent = `${len} / 280`;

        // Update color formatting depending on limits
        const counterWrapper = charCounter.parentElement;
        counterWrapper.classList.remove('warning', 'danger');
        
        if (len > 280) {
            counterWrapper.classList.add('danger');
            postTweetBtn.disabled = true;
        } else if (len > 250) {
            counterWrapper.classList.add('warning');
            postTweetBtn.disabled = false;
        } else if (len === 0) {
            postTweetBtn.disabled = true;
        } else {
            postTweetBtn.disabled = false;
        }
    }

    function postTweet() {
        const text = encodeURIComponent(composerTextarea.value);
        const url = encodeURIComponent(activeTweetUrl);
        const twitterUrl = `https://twitter.com/intent/tweet?text=${text}&url=${url}`;
        
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
        closeComposerModal();
        showToast("Opening Twitter share window...");
    }
});
