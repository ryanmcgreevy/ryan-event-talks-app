/**
 * BigQuery Release Notes Hub - Frontend Logic
 * Implements: Asynchronous fetching, real-time filtering, search matching,
 * theme management, and custom Twitter composer with precise char counting.
 */

document.addEventListener('DOMContentLoaded', () => {
    // Application State
    const state = {
        releases: [],
        filters: {
            search: '',
            category: 'all'
        },
        theme: 'dark',
        activeHashtags: new Set(['#BigQuery', '#GoogleCloud']),
        currentLink: '',
        currentDate: ''
    };

    // DOM Elements
    const elements = {
        loader: document.getElementById('loader'),
        emptyState: document.getElementById('empty-state'),
        notesContainer: document.getElementById('notes-container'),
        refreshBtn: document.getElementById('refresh-btn'),
        refreshIcon: document.querySelector('#refresh-btn i'),
        lastUpdatedText: document.getElementById('last-updated-text'),
        statusDot: document.querySelector('.status-dot'),
        searchInput: document.getElementById('search-input'),
        clearSearchBtn: document.getElementById('clear-search-btn'),
        categoryFilters: document.getElementById('category-filters'),
        resetFiltersBtn: document.getElementById('reset-filters-btn'),
        themeToggle: document.getElementById('theme-toggle'),
        statTotalDays: document.getElementById('stat-total-days'),
        statTotalUpdates: document.getElementById('stat-total-updates'),
        
        // Modal elements
        tweetModal: document.getElementById('tweet-modal'),
        closeModalBtn: document.getElementById('close-modal-btn'),
        tweetTextarea: document.getElementById('tweet-textarea'),
        charCount: document.getElementById('char-count'),
        charWarningMsg: document.getElementById('char-warning-msg'),
        progressCircle: document.getElementById('progress-circle'),
        hashtagPills: document.querySelectorAll('.hashtag-pill'),
        tweetPreviewText: document.getElementById('tweet-preview-text'),
        copyTweetBtn: document.getElementById('copy-tweet-btn'),
        copyIcon: document.getElementById('copy-icon'),
        postTweetBtn: document.getElementById('post-tweet-btn')
    };

    // Initialize the app
    init();

    function init() {
        setupTheme();
        registerEventListeners();
        fetchReleases(false);
    }

    // ==========================================================================
    // THEME MANAGEMENT
    // ==========================================================================
    function setupTheme() {
        const savedTheme = localStorage.getItem('bq-notes-theme');
        if (savedTheme) {
            state.theme = savedTheme;
        } else {
            // Check system preference
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            state.theme = prefersDark ? 'dark' : 'light';
        }
        document.documentElement.setAttribute('data-theme', state.theme);
        updateThemeToggleIcons();
    }

    function toggleTheme() {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', state.theme);
        localStorage.setItem('bq-notes-theme', state.theme);
        updateThemeToggleIcons();
    }

    function updateThemeToggleIcons() {
        // Lucide handles icon switches, HTML updates are driven by CSS attributes
    }

    // ==========================================================================
    // DATA FETCHING
    // ==========================================================================
    async function fetchReleases(forceRefresh = false) {
        showLoader(true);
        setRefreshButtonState(true);

        const url = forceRefresh ? '/api/releases?refresh=true' : '/api/releases';
        
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            
            if (data.success) {
                state.releases = data.entries;
                updateLastUpdated(data.last_updated, data.fresh);
                renderFeed();
            } else {
                showErrorState(data.error || 'Failed to fetch release notes');
            }
        } catch (error) {
            console.error('Fetch error:', error);
            showErrorState(error.message || 'Unable to connect to server');
        } finally {
            showLoader(false);
            setRefreshButtonState(false);
        }
    }

    function showLoader(show) {
        if (show) {
            elements.loader.style.display = 'flex';
            elements.notesContainer.style.display = 'none';
            elements.emptyState.style.display = 'none';
        } else {
            elements.loader.style.display = 'none';
        }
    }

    function setRefreshButtonState(isLoading) {
        if (isLoading) {
            elements.refreshBtn.disabled = true;
            elements.refreshIcon.classList.add('spinning');
        } else {
            elements.refreshBtn.disabled = false;
            elements.refreshIcon.classList.remove('spinning');
        }
    }

    function updateLastUpdated(timestamp, isFresh) {
        if (!timestamp) {
            elements.lastUpdatedText.textContent = 'Unknown status';
            elements.statusDot.className = 'status-dot stale';
            return;
        }

        const date = new Date(timestamp);
        const formattedTime = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        elements.lastUpdatedText.textContent = `Updated at ${formattedTime}`;
        elements.statusDot.className = 'status-dot';
        
        if (!isFresh) {
            elements.statusDot.title = 'Serving cached data';
        } else {
            elements.statusDot.title = 'Fetched fresh from BigQuery';
        }
    }

    function showErrorState(errorMsg) {
        elements.statusDot.className = 'status-dot error';
        elements.lastUpdatedText.textContent = 'Fetch failed';
        
        elements.notesContainer.style.display = 'none';
        elements.emptyState.style.display = 'flex';
        
        const titleEl = elements.emptyState.querySelector('h3');
        const descEl = elements.emptyState.querySelector('p');
        
        titleEl.textContent = 'Oops! Something went wrong';
        descEl.textContent = `Failed to load release notes: ${errorMsg}. Please try refreshing in a moment.`;
    }

    // ==========================================================================
    // FILTERING & RENDERING
    // ==========================================================================
    function getCategoryType(rawType) {
        const type = rawType.toLowerCase();
        if (type.includes('feature')) return 'feature';
        if (type.includes('issue')) return 'issue';
        if (type.includes('deprecation')) return 'deprecation';
        return 'other';
    }

    function escapeRegex(string) {
        return string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    }

    function highlightText(text, searchWord) {
        if (!searchWord || !searchWord.trim()) return text;
        
        // Match word boundaries or substring depending on length
        const escapedQuery = escapeRegex(searchWord.trim());
        const regex = new RegExp(`(${escapedQuery})`, 'gi');
        return text.replace(regex, '<mark class="highlight">$1</mark>');
    }

    function renderFeed() {
        const searchQuery = state.filters.search.toLowerCase().trim();
        const selectedCategory = state.filters.category;
        
        elements.notesContainer.innerHTML = '';
        
        let totalFilteredDays = 0;
        let totalFilteredUpdates = 0;

        state.releases.forEach(day => {
            // Filter the updates inside this day
            const filteredUpdates = day.updates.filter(update => {
                const typeClass = getCategoryType(update.type);
                
                // 1. Category Filter
                if (selectedCategory !== 'all' && typeClass !== selectedCategory) {
                    return false;
                }
                
                // 2. Search query Filter
                if (searchQuery) {
                    const textMatches = update.text.toLowerCase().includes(searchQuery);
                    const typeMatches = update.type.toLowerCase().includes(searchQuery);
                    const dateMatches = day.date.toLowerCase().includes(searchQuery);
                    return textMatches || typeMatches || dateMatches;
                }
                
                return true;
            });

            if (filteredUpdates.length > 0) {
                totalFilteredDays++;
                totalFilteredUpdates += filteredUpdates.length;
                
                // Create Timeline Card for Day
                const dayCard = document.createElement('div');
                dayCard.className = 'timeline-day';
                
                // Node Icon
                let nodeIcon = 'calendar';
                if (filteredUpdates.some(u => getCategoryType(u.type) === 'issue')) {
                    nodeIcon = 'alert-circle';
                } else if (filteredUpdates.some(u => getCategoryType(u.type) === 'deprecation')) {
                    nodeIcon = 'alert-triangle';
                } else if (filteredUpdates.every(u => getCategoryType(u.type) === 'feature')) {
                    nodeIcon = 'sparkles';
                }
                
                const updatesHtml = filteredUpdates.map((update, index) => {
                    const typeClass = getCategoryType(update.type);
                    const highlightedHtml = highlightText(update.html, searchQuery);
                    const highlightedType = highlightText(update.type, searchQuery);
                    
                    let badgeIcon = 'info';
                    if (typeClass === 'feature') badgeIcon = 'sparkles';
                    if (typeClass === 'issue') badgeIcon = 'alert-circle';
                    if (typeClass === 'deprecation') badgeIcon = 'alert-triangle';

                    // Convert raw updates structure back to HTML, injecting highlighted values
                    return `
                        <div class="update-item" data-index="${index}">
                            <div class="update-item-header">
                                <span class="badge badge-${typeClass}">
                                    <i data-lucide="${badgeIcon}"></i>
                                    <span>${highlightedType}</span>
                                </span>
                                
                                <div class="update-item-actions">
                                    <button class="btn btn-share-tweet" data-day-date="${day.date}" data-day-link="${day.link}">
                                        <i data-lucide="twitter"></i>
                                        <span>Tweet</span>
                                    </button>
                                </div>
                            </div>
                            <div class="update-body">${highlightedHtml}</div>
                        </div>
                    `;
                }).join('');

                const highlightedDate = highlightText(day.date, searchQuery);

                dayCard.innerHTML = `
                    <div class="timeline-node">
                        <i data-lucide="${nodeIcon}"></i>
                    </div>
                    <div class="timeline-content-wrapper">
                        <div class="timeline-header">
                            <h2 class="timeline-date">${highlightedDate}</h2>
                            <a href="${day.link}" target="_blank" rel="noopener noreferrer" class="timeline-source-link" title="Open official release notes">
                                <span>Official Docs</span>
                                <i data-lucide="external-link"></i>
                            </a>
                        </div>
                        <div class="day-updates-list">
                            ${updatesHtml}
                        </div>
                    </div>
                `;
                
                elements.notesContainer.appendChild(dayCard);
            }
        });

        // Update Stats
        elements.statTotalDays.textContent = totalFilteredDays;
        elements.statTotalUpdates.textContent = totalFilteredUpdates;

        // Render Lucide Icons inside the newly added elements
        lucide.createIcons();

        // Manage Visibility (Empty State vs. Feed)
        if (totalFilteredUpdates === 0) {
            elements.notesContainer.style.display = 'none';
            elements.emptyState.style.display = 'flex';
            // Ensure correct message
            const titleEl = elements.emptyState.querySelector('h3');
            const descEl = elements.emptyState.querySelector('p');
            titleEl.textContent = 'No release notes match your filters';
            descEl.textContent = 'Try adjusting your search terms or selecting a different category filter.';
        } else {
            elements.notesContainer.style.display = 'flex';
            elements.emptyState.style.display = 'none';
        }

        // Attach event listeners to newly rendered Tweet buttons
        document.querySelectorAll('.btn-share-tweet').forEach(btn => {
            btn.addEventListener('click', handleTweetBtnClick);
        });
    }

    // ==========================================================================
    // TWEET COMPOSER SYSTEM
    // ==========================================================================
    function handleTweetBtnClick(e) {
        const button = e.currentTarget;
        const updateItem = button.closest('.update-item');
        const dayDate = button.getAttribute('data-day-date');
        const dayLink = button.getAttribute('data-day-link');
        
        // Find raw data by traversing
        const index = parseInt(updateItem.getAttribute('data-index'), 10);
        
        // Find corresponding day and update in the state
        const dayData = state.releases.find(d => d.date === dayDate);
        if (!dayData) return;
        
        const updateData = dayData.updates.filter(u => {
            if (state.filters.category === 'all') return true;
            return getCategoryType(u.type) === state.filters.category;
        })[index];
        
        if (!updateData) return;

        openTweetModal(updateData, dayData.date, dayData.link);
    }

    function openTweetModal(update, date, link) {
        state.currentLink = link;
        state.currentDate = date;
        
        // Reset Hashtag selections to defaults
        state.activeHashtags = new Set(['#BigQuery', '#GoogleCloud']);
        elements.hashtagPills.forEach(pill => {
            const tag = pill.getAttribute('data-tag');
            if (state.activeHashtags.has(tag)) {
                pill.classList.add('active');
            } else {
                pill.classList.remove('active');
            }
        });

        // Construct initial text draft
        // Format: 📢 BigQuery [Type] (Date): Description
        const type = update.type;
        const cleanDesc = update.text;
        const prefix = `📢 BigQuery [${type}] (${date}): `;
        
        // Allocate space for prefix, spacing, link (23 chars), and default hashtags
        // Let's compute maximum allowed length for description
        const baseTagsText = Array.from(state.activeHashtags).join(' ');
        const reservedLen = prefix.length + 4 + 23 + baseTagsText.length; // 4 is spacing/newlines, 23 is shortened URL
        const maxDescLen = 280 - reservedLen;
        
        let draftDesc = cleanDesc;
        if (draftDesc.length > maxDescLen) {
            draftDesc = draftDesc.substring(0, maxDescLen - 3).trim() + '...';
        }
        
        const initialText = `${prefix}${draftDesc}\n\n${baseTagsText}\n${link}`;
        
        elements.tweetTextarea.value = initialText;
        updateTweetComposerMetrics();

        // Show Modal
        elements.tweetModal.classList.add('active');
        elements.tweetTextarea.focus();
    }

    function closeTweetModal() {
        elements.tweetModal.classList.remove('active');
    }

    // Precise Twitter character counting (treating all links as exactly 23 chars)
    function calculateTweetLength(text) {
        const urlRegex = /https?:\/\/[^\s]+/g;
        const urls = text.match(urlRegex) || [];
        // Remove URLs from counting
        const textWithoutUrls = text.replace(urlRegex, '');
        // Length of remaining text + 23 chars per URL
        return textWithoutUrls.length + (urls.length * 23);
    }

    function updateTweetComposerMetrics() {
        const text = elements.tweetTextarea.value;
        const length = calculateTweetLength(text);
        
        // Text display
        elements.charCount.textContent = `${length} / 280`;
        
        // Circular progress circle
        const radius = 9;
        const circumference = 2 * Math.PI * radius; // 56.548
        
        const limitPercentage = Math.min(length / 280, 1);
        const strokeDashoffset = circumference - (limitPercentage * circumference);
        
        elements.progressCircle.style.strokeDashoffset = strokeDashoffset;
        
        // Warnings & Button state
        if (length > 280) {
            elements.progressCircle.style.stroke = 'var(--color-deprecation)';
            elements.charCount.classList.add('text-error');
            elements.charWarningMsg.style.display = 'block';
            elements.postTweetBtn.disabled = true;
            elements.postTweetBtn.style.opacity = '0.5';
        } else {
            // Transition color from blue to amber as it gets close to limit
            if (length >= 260) {
                elements.progressCircle.style.stroke = 'var(--color-issue)';
            } else {
                elements.progressCircle.style.stroke = 'var(--twitter-color)';
            }
            elements.charCount.classList.remove('text-error');
            elements.charWarningMsg.style.display = 'none';
            elements.postTweetBtn.disabled = false;
            elements.postTweetBtn.style.opacity = '1';
        }

        // Live preview panel
        // Replace links in preview with styled anchor tags for aesthetic feel
        const previewHtml = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/https?:\/\/[^\s]+/g, (url) => `<a href="${url}" target="_blank" onclick="event.preventDefault()">${url}</a>`)
            .replace(/(^|\s)(#[a-z\d-_]+)/gi, '$1<span class="text-twitter">$2</span>');

        elements.tweetPreviewText.innerHTML = previewHtml;
    }

    function handleHashtagToggle(e) {
        const pill = e.currentTarget;
        const tag = pill.getAttribute('data-tag');
        let text = elements.tweetTextarea.value;
        
        // Parse current links so we can reconstruct nicely
        const urlRegex = /https?:\/\/[^\s]+/g;
        const links = text.match(urlRegex) || [];
        
        // Remove links from body temporarily to handle hashtags easier
        let textWithoutLinks = text.replace(urlRegex, '').trim();

        if (state.activeHashtags.has(tag)) {
            // Remove hashtag
            state.activeHashtags.delete(tag);
            pill.classList.remove('active');
            
            // Remove from text
            const escapedTag = escapeRegex(tag);
            const regex = new RegExp(`\\s*${escapedTag}`, 'g');
            textWithoutLinks = textWithoutLinks.replace(regex, '').trim();
        } else {
            // Add hashtag
            state.activeHashtags.add(tag);
            pill.classList.add('active');
            
            // Append at the end of text body
            textWithoutLinks = textWithoutLinks + ' ' + tag;
        }

        // Reassemble text with links
        if (links.length > 0) {
            elements.tweetTextarea.value = `${textWithoutLinks.trim()}\n\n${links.join('\n')}`;
        } else {
            elements.tweetTextarea.value = textWithoutLinks;
        }

        updateTweetComposerMetrics();
        elements.tweetTextarea.focus();
    }

    async function copyTweetToClipboard() {
        const text = elements.tweetTextarea.value;
        try {
            await navigator.clipboard.writeText(text);
            
            // UI feedback animation
            elements.copyTweetBtn.classList.remove('btn-secondary');
            elements.copyTweetBtn.classList.add('btn-primary');
            elements.copyTweetBtn.querySelector('span').textContent = 'Copied!';
            elements.copyIcon.setAttribute('data-lucide', 'check');
            lucide.createIcons();
            
            setTimeout(() => {
                elements.copyTweetBtn.classList.remove('btn-primary');
                elements.copyTweetBtn.classList.add('btn-secondary');
                elements.copyTweetBtn.querySelector('span').textContent = 'Copy Post';
                elements.copyIcon.setAttribute('data-lucide', 'clipboard');
                lucide.createIcons();
            }, 2000);
        } catch (err) {
            console.error('Clipboard copy failed: ', err);
            alert('Failed to copy to clipboard. Please select the text and copy manually.');
        }
    }

    function postToX() {
        const text = elements.tweetTextarea.value;
        const encodedText = encodeURIComponent(text);
        const xUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        window.open(xUrl, '_blank', 'noopener,noreferrer');
    }

    // ==========================================================================
    // EVENT REGISTRATION
    // ==========================================================================
    function registerEventListeners() {
        // Refresh Button
        elements.refreshBtn.addEventListener('click', () => {
            fetchReleases(true);
        });

        // Search Input
        elements.searchInput.addEventListener('input', (e) => {
            state.filters.search = e.target.value;
            if (state.filters.search.length > 0) {
                elements.clearSearchBtn.style.display = 'flex';
            } else {
                elements.clearSearchBtn.style.display = 'none';
            }
            renderFeed();
        });

        // Clear Search
        elements.clearSearchBtn.addEventListener('click', () => {
            elements.searchInput.value = '';
            state.filters.search = '';
            elements.clearSearchBtn.style.display = 'none';
            renderFeed();
            elements.searchInput.focus();
        });

        // Category Pills
        elements.categoryFilters.addEventListener('click', (e) => {
            const pill = e.target.closest('.pill');
            if (!pill) return;
            
            // Update active state in UI
            elements.categoryFilters.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            
            // Set state filter and render
            state.filters.category = pill.getAttribute('data-type');
            renderFeed();
        });

        // Reset Filter buttons (from Empty state card)
        elements.resetFiltersBtn.addEventListener('click', resetAllFilters);

        // Theme Toggle
        elements.themeToggle.addEventListener('click', toggleTheme);

        // Tweet Modal events
        elements.closeModalBtn.addEventListener('click', closeTweetModal);
        
        // Close modal when clicking outside card
        elements.tweetModal.addEventListener('click', (e) => {
            if (e.target === elements.tweetModal) {
                closeTweetModal();
            }
        });

        // Textarea input
        elements.tweetTextarea.addEventListener('input', updateTweetComposerMetrics);

        // Hashtag toggles
        elements.hashtagPills.forEach(pill => {
            pill.addEventListener('click', handleHashtagToggle);
        });

        // Copy button
        elements.copyTweetBtn.addEventListener('click', copyTweetToClipboard);

        // Post button
        elements.postTweetBtn.addEventListener('click', postToX);

        // Keyboard navigation to close modal
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && elements.tweetModal.classList.contains('active')) {
                closeTweetModal();
            }
        });
    }

    function resetAllFilters() {
        elements.searchInput.value = '';
        state.filters.search = '';
        elements.clearSearchBtn.style.display = 'none';
        
        elements.categoryFilters.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        elements.categoryFilters.querySelector('.pill[data-type="all"]').classList.add('active');
        state.filters.category = 'all';
        
        renderFeed();
    }
});
