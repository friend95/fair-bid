import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

document.addEventListener('DOMContentLoaded', () => {
  const usernameDisplay = document.getElementById('username-display');
  const productsGrid = document.getElementById('products-grid');
  const loadingSpinner = document.getElementById('loading-spinner');
  const emptyState = document.getElementById('empty-state');

  // Server Time Sync
  let serverTimeOffset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
    serverTimeOffset = snap.val() || 0;
  });

  function getRealTime() {
    return new Date().getTime() + serverTimeOffset;
  }
  
  let globalTimerInterval = null;
  let dashboardCarouselInterval = null;

  // Dropdown & Logout logic has been moved to js/navbar.js

  // 1. Auth & User Info handled in navbar.js
  let allProducts = [];
  let currentCategory = 'all';
  let searchQuery = '';

  // 2. Fetch Products from RTDB
  async function fetchProducts() {
    try {
      const productsRef = ref(db, 'products');
      const snapshot = await get(productsRef);
      
      loadingSpinner.style.display = 'none';

      if (snapshot.exists()) {
        const productsData = snapshot.val();
        const productKeys = Object.keys(productsData);
        allProducts = productKeys.map(key => ({ id: key, ...productsData[key] })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        updateLiveCount();
        applyFiltersAndRender();
      } else {
        // No products found
        allProducts = [];
        applyFiltersAndRender();
      }
    } catch (error) {
      console.error("Error fetching products:", error);
      loadingSpinner.style.display = 'none';
      emptyState.style.display = 'flex';
      emptyState.querySelector('p').textContent = "Failed to load auctions.";
    }
  }

  function updateLiveCount() {
    const now = getRealTime();
    const liveProducts = allProducts.filter(p => p.status !== 'completed' && (!p.endTime || now < p.endTime));
    const liveCountEl = document.getElementById('live-count');
    if (liveCountEl) liveCountEl.textContent = liveProducts.length;
  }

  function applyFiltersAndRender() {
    let filtered = allProducts;
    const now = getRealTime();
    
    const sectionHeading = document.querySelector('.section-heading');
    const emptyStateText = emptyState.querySelector('p');

    if (currentCategory === 'winning_history') {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        filtered = [];
        if (sectionHeading) sectionHeading.textContent = "Winning History";
        if (emptyStateText) emptyStateText.textContent = "Please log in to view your history.";
      } else {
        filtered = filtered.filter(p => {
          const isEnded = p.status === 'completed' || (p.endTime && now >= p.endTime);
          const isWinner = p.winnerId === currentUser.uid || (p.lastBidderId === currentUser.uid && isEnded);
          return isEnded && isWinner;
        });
        if (sectionHeading) sectionHeading.textContent = "Your Winning History";
        if (emptyStateText) emptyStateText.textContent = "You haven't won any auctions yet.";
      }
    } else if (currentCategory === 'ended') {
      // Show ONLY ended auctions (status completed OR time expired)
      filtered = filtered.filter(p => p.status === 'completed' || (p.endTime && now >= p.endTime));
      if (sectionHeading) sectionHeading.textContent = "Ended Auctions";
      if (emptyStateText) emptyStateText.textContent = "No ended auctions found.";
    } else {
      // Show ONLY live auctions
      filtered = filtered.filter(p => p.status !== 'completed' && (!p.endTime || now < p.endTime));

      // Apply category filter if not "all"
      if (currentCategory !== 'all') {
        filtered = filtered.filter(p => p.category === currentCategory);
      }
      
      if (sectionHeading) sectionHeading.textContent = "Live Auctions";
      if (emptyStateText) emptyStateText.textContent = "No live auctions match your filter.";
    }

    if (searchQuery.trim() !== '') {
      const sq = searchQuery.toLowerCase();
      filtered = filtered.filter(p => (p.productName && p.productName.toLowerCase().includes(sq)) || (p.description && p.description.toLowerCase().includes(sq)));
    }
    renderProductsArray(filtered);
  }

  // HTML Escape utility to prevent XSS
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // 3. Render Array to DOM
  function renderProductsArray(products) {
    productsGrid.innerHTML = '';
    
    if (products.length === 0) {
      emptyState.style.display = 'flex';
      return;
    }

    products.forEach((product, index) => {
      const card = document.createElement('a');
      card.href = `bidding.html?id=${product.id}`;
      card.className = 'auction-card';
      
      // Add cascade delay staggered animation, cap at 0.5s so long lists don't take forever
      card.style.animationDelay = `${Math.min(index * 0.06, 0.5)}s`;

      // Format Price (Use current price if available)
      const formattedPrice = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR'
      }).format(product.currentPrice || product.basePrice || 0);

      // Bid Count
      const bidCount = product.bids ? Object.keys(product.bids).length : 0;

      // Format Date roughly
      const date = product.createdAt ? new Date(product.createdAt) : new Date();
      const timeString = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      
      const isEnded = product.status === 'completed' || (product.endTime && getRealTime() >= product.endTime);

      let endedTimeString = '';
      if (isEnded && product.endTime) {
        endedTimeString = new Date(product.endTime).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit' });
      }

      const safeName = escapeHtml(product.productName) || 'Unnamed Product';
      const safeImageUrl = encodeURI(product.imageUrl || '');

      // Parse all images for the carousel
      const imagesArray = product.imageUrls || (product.imageUrl ? [product.imageUrl] : []);
      // Pre-encode the array to safely store it in the DOM data attribute
      const imagesJson = JSON.stringify(imagesArray.map(url => encodeURI(url))).replace(/"/g, '&quot;');
      const showCarousel = imagesArray.length > 1;

      card.innerHTML = `
        <div class="card-image-wrapper card-carousel" data-images="${imagesJson}" data-current-index="0">
          <img src="${imagesArray[0] ? encodeURI(imagesArray[0]) : safeImageUrl}" alt="${safeName}" class="card-image carousel-img" loading="lazy" />
          ${showCarousel ? `
          <div class="card-image-nav">
            <button class="card-nav-btn prev-btn" aria-label="Previous image">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>
            <button class="card-nav-btn next-btn" aria-label="Next image">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          </div>
          ` : ''}
          <div class="card-timer-badge ${isEnded ? 'ending' : ''}" data-starttime="${product.startTime || ''}" data-endtime="${product.endTime || ''}" data-status="${escapeHtml(product.status || '')}">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width: 14px; height: 14px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <span class="timer-text">${isEnded ? 'Ended' : 'Calculating...'}</span>
          </div>
        </div>
        <div class="card-content">
          <h3 class="card-title">${safeName}</h3>
          ${product.isGroupAuction ? `<div style="font-size: 0.8rem; font-weight: 600; color: #4F46E5; background: #EEF2FF; border: 1px solid #A5B4FC; padding: 2px 8px; border-radius: 4px; display: inline-block; margin-bottom: 8px;">📦 Bundle (${parseInt(product.lotSize) || 0} items)</div>` : ''}
          <div class="card-price">${formattedPrice}</div>
          
          <div class="card-meta">
            <div class="card-meta-item">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span>${bidCount} Bids</span>
            </div>
            <div class="card-meta-item">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
              <span>${isEnded && product.endTime ? 'Ended ' + endedTimeString : 'Started ' + timeString}</span>
            </div>
          </div>
        </div>
      `;

      productsGrid.appendChild(card);
    });
  }

  // 4. Setup Filters and Search
  function setupFilters() {
    const categoryPills = document.querySelectorAll('.category-pill');
    const searchInput = document.getElementById('search-input');

    if (categoryPills.length > 0) {
      categoryPills.forEach(pill => {
        pill.addEventListener('click', (e) => {
          categoryPills.forEach(p => p.classList.remove('active'));
          e.target.classList.add('active');
          currentCategory = e.target.getAttribute('data-category') || 'all';
          applyFiltersAndRender();
        });
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        applyFiltersAndRender();
      });
    }
  }

  setupFilters();

  // Carousel Event Delegation
  productsGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.card-nav-btn');
    if (!btn) return;
    
    e.preventDefault(); // Stop navigating to bidding page
    e.stopPropagation();

    const carousel = btn.closest('.card-carousel');
    if (!carousel) return;

    const imgEl = carousel.querySelector('.carousel-img');
    const imagesRaw = carousel.getAttribute('data-images');
    if (!imagesRaw || !imgEl) return;

    try {
      const images = JSON.parse(imagesRaw);
      let currentIndex = parseInt(carousel.getAttribute('data-current-index'), 10) || 0;

      if (btn.classList.contains('prev-btn')) {
        currentIndex = (currentIndex - 1 + images.length) % images.length;
      } else {
        currentIndex = (currentIndex + 1) % images.length;
      }

      carousel.setAttribute('data-current-index', currentIndex);
      imgEl.src = images[currentIndex];
    } catch (err) {
      console.error('Error parsing carousel images:', err);
    }
  });

  // Trigger fetch
  fetchProducts();

  // Global Timer Update Loop
  function startDashboardTimers() {
    if (globalTimerInterval) clearInterval(globalTimerInterval);
    
    globalTimerInterval = setInterval(() => {
      const badges = document.querySelectorAll('.card-timer-badge');
      const now = getRealTime();
      
      badges.forEach(badge => {
        const startTimeStr = badge.getAttribute('data-starttime');
        const endTimeStr = badge.getAttribute('data-endtime');
        const status = badge.getAttribute('data-status');
        const textSpan = badge.querySelector('.timer-text');
        
        if (status === 'completed') {
          textSpan.textContent = 'Auction Ended';
          badge.classList.add('ending');
          return;
        }

        if (startTimeStr) {
          const startTime = parseInt(startTimeStr, 10);
          if (now < startTime) {
            const distance = startTime - now;
            const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((distance % (1000 * 60)) / 1000);
            textSpan.textContent = `Starts in ${hours}h ${minutes}m ${seconds}s`;
            badge.classList.remove('ending');
            return;
          }
        }

        if (!endTimeStr) {
          textSpan.textContent = 'Waiting for bid';
          return;
        }

        const endTime = parseInt(endTimeStr, 10);
        const distance = endTime - now;

        if (distance <= 0) {
          textSpan.textContent = 'Auction Ended';
          badge.classList.add('ending');
        } else {
          const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
          const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
          const seconds = Math.floor((distance % (1000 * 60)) / 1000);
          
          textSpan.textContent = `${hours}h ${minutes}m ${seconds}s`;
          
          if (distance < 30000) {
             badge.classList.add('ending');
          } else {
             badge.classList.remove('ending');
          }
        }
      });
    }, 1000);
  }

  // Auto-Slide Image Carousels
  function startDashboardCarousels() {
    if (dashboardCarouselInterval) clearInterval(dashboardCarouselInterval);
    
    dashboardCarouselInterval = setInterval(() => {
      const carousels = document.querySelectorAll('.card-carousel');
      carousels.forEach(carousel => {
        const imagesRaw = carousel.getAttribute('data-images');
        if (!imagesRaw) return;
        
        try {
          const images = JSON.parse(imagesRaw);
          if (images.length > 1) {
            const imgEl = carousel.querySelector('.carousel-img');
            let currentIndex = parseInt(carousel.getAttribute('data-current-index'), 10) || 0;
            
            currentIndex = (currentIndex + 1) % images.length;
            carousel.setAttribute('data-current-index', currentIndex);
            if(imgEl) imgEl.src = images[currentIndex];
          }
        } catch(e) {}
      });
    }, 3500); // Loop every 3.5 seconds
  }

  // Start the loops immediately
  startDashboardTimers();
  startDashboardCarousels();
});
