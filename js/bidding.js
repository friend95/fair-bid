import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, get, onValue, runTransaction, push, child, remove } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// Utility formatting
const formatCurrency = (num) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(num);

// HTML Escape utility to prevent XSS
function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const productId = urlParams.get('id');

  if (!productId) {
    alert("No product ID specified");
    window.location.href = 'dashboard.html';
    return;
  }

  const loadingOverlay = document.getElementById('loading-overlay');
  const biddingContainer = document.getElementById('bidding-container');
  
  // UI Elements
  const prodImage = document.getElementById('prod-image');
  const imageNav = document.getElementById('image-nav');
  const prevImgBtn = document.getElementById('prev-img-btn');
  const nextImgBtn = document.getElementById('next-img-btn');
  const imageIndicators = document.getElementById('image-indicators');
  
  const bundleDetailsContainer = document.getElementById('bundle-details-container');
  const bundleLotSize = document.getElementById('bundle-lot-size');
  const bundleDesc = document.getElementById('bundle-desc');
  
  const prodTitle = document.getElementById('prod-title');
  const prodDesc = document.getElementById('prod-desc');
  const prodBase = document.getElementById('prod-base');
  const prodCurrent = document.getElementById('prod-current');
  const timerDisplay = document.getElementById('timer-display');
  const timerText = document.querySelector('.timer-text');
  
  const bidForm = document.getElementById('bid-form');
  const bidAmountInput = document.getElementById('bidAmount');
  const bidBtn = document.getElementById('bid-btn');
  const ledgerList = document.getElementById('ledger-list');
  const deleteBtn = document.getElementById('delete-auction-btn');

  // Error UI
  const errDiv = document.getElementById('error-msg');
  const errText = document.getElementById('error-text');

  const showError = (msg) => {
    if(errText) errText.textContent = msg;
    if(errDiv) {
      errDiv.classList.add('visible');
      setTimeout(() => errDiv.classList.remove('visible'), 3000); // Temporary error
    }
  };

  let currentUserId = null;
  let currentUserName = "Anonymous";
  let currentUserBalance = 0;
  let currentUserRole = "user";
  let productRef = ref(db, 'products/' + productId);
  let localProductState = null;
  let timerInterval = null;
  let isDeleting = false;
  
  let currentImageIndex = 0;
  let currentImageUrls = [];

  // Realtime Server Time Sync
  let serverTimeOffset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
    serverTimeOffset = snap.val() || 0;
  });

  function getRealTime() {
    return new Date().getTime() + serverTimeOffset;
  }

  // 1. Auth Setup
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      currentUserId = user.uid;
      // Fetch user details for the ledger and validation
      try {
        const uSnap = await get(ref(db, 'users/' + user.uid));
        if (uSnap.exists()) {
          const uData = uSnap.val();
          currentUserName = uData.name || "User";
          currentUserBalance = uData.balance || 0;
          currentUserRole = uData.role || "user";
        }
      } catch (e) {
        console.error(e);
      }
    } else {
      window.location.href = 'index.html'; // Must be logged in to bid
    }
  });

  // 2. Realtime Listener
  onValue(productRef, (snapshot) => {
    if (snapshot.exists()) {
      loadingOverlay.style.display = 'none';
      biddingContainer.style.display = 'grid';

      const data = snapshot.val();
      localProductState = data;

      // Update basic UI
      currentImageUrls = data.imageUrls || (data.imageUrl ? [data.imageUrl] : []);
      if (currentImageUrls.length > 0) {
        if (currentImageIndex >= currentImageUrls.length) currentImageIndex = 0;
        prodImage.src = currentImageUrls[currentImageIndex];
        
        if (currentImageUrls.length > 1) {
          if (imageNav) imageNav.style.display = 'flex';
          renderImageIndicators();
          startAutoSlide();
        } else {
          if (imageNav) imageNav.style.display = 'none';
          if (imageIndicators) imageIndicators.style.display = 'none';
          if (carouselAutoSlideInterval) clearInterval(carouselAutoSlideInterval);
        }
      }

      prodTitle.textContent = data.productName;
      prodDesc.textContent = data.description;
      prodBase.textContent = formatCurrency(data.basePrice);

      // Group Auction UI
      if (data.isGroupAuction && bundleDetailsContainer) {
         bundleDetailsContainer.style.display = 'block';
         if (bundleLotSize) bundleLotSize.textContent = data.lotSize || 2;
         if (bundleDesc) bundleDesc.textContent = data.bundleDetails || 'No additional details provided.';
      } else if (bundleDetailsContainer) {
         bundleDetailsContainer.style.display = 'none';
      }

      // Ownership check for Deletion UI
      if (deleteBtn) {
        if (currentUserId === data.ownerId) {
          deleteBtn.style.display = 'inline-flex';
        } else {
          deleteBtn.style.display = 'none';
        }
      }

      const currentPrice = data.currentPrice || data.basePrice;
      prodCurrent.textContent = formatCurrency(currentPrice);
      
      // Minimum bid is currentPrice + 1
      bidAmountInput.min = currentPrice + 1;

      // Render Ledger
      renderLedger(data.bids || {});

      // Manage Timer
      manageTimer(data.startTime, data.endTime);
    } else {
      if (!isDeleting) {
        alert("Product not found!");
        window.location.href = 'dashboard.html';
      }
    }
  });

  // Carousel Logic
  let carouselAutoSlideInterval = null;

  function nextImage() {
    if (currentImageUrls.length <= 1) return;
    currentImageIndex = (currentImageIndex + 1) % currentImageUrls.length;
    prodImage.src = currentImageUrls[currentImageIndex];
    renderImageIndicators();
  }

  function startAutoSlide() {
    if (carouselAutoSlideInterval) clearInterval(carouselAutoSlideInterval);
    carouselAutoSlideInterval = setInterval(nextImage, 3500);
  }

  function resetAutoSlide() {
    if (carouselAutoSlideInterval) {
      clearInterval(carouselAutoSlideInterval);
      startAutoSlide();
    }
  }

  if (prevImgBtn) {
    prevImgBtn.addEventListener('click', () => {
      if (currentImageUrls.length <= 1) return;
      currentImageIndex = (currentImageIndex - 1 + currentImageUrls.length) % currentImageUrls.length;
      prodImage.src = currentImageUrls[currentImageIndex];
      renderImageIndicators();
      resetAutoSlide();
    });
  }

  if (nextImgBtn) {
    nextImgBtn.addEventListener('click', () => {
      nextImage();
      resetAutoSlide();
    });
  }

  function renderImageIndicators() {
    if (!imageIndicators) return;
    imageIndicators.style.display = 'flex';
    imageIndicators.innerHTML = '';
    currentImageUrls.forEach((_, idx) => {
      const dot = document.createElement('div');
      dot.style.width = '8px';
      dot.style.height = '8px';
      dot.style.borderRadius = '50%';
      dot.style.background = idx === currentImageIndex ? 'var(--primary)' : 'rgba(0,0,0,0.3)';
      dot.style.transition = 'background 0.2s';
      imageIndicators.appendChild(dot);
    });
  }

  // 3. Render Ledger
  function renderLedger(bidsObj) {
    ledgerList.innerHTML = '';
    const bidKeys = Object.keys(bidsObj);
    if (bidKeys.length === 0) {
      ledgerList.innerHTML = '<p style="color: var(--text-secondary); font-size: 0.9rem;">No bids yet. Be the first!</p>';
      return;
    }

    // Sort by timestamp descending
    const bidsArray = bidKeys.map(k => bidsObj[k]).sort((a, b) => b.timestamp - a.timestamp);

    bidsArray.forEach((bid, index) => {
      const item = document.createElement('div');
      item.className = `ledger-item ${index === 0 ? 'newest' : ''}`;
      
      const timeStr = new Date(bid.timestamp).toLocaleTimeString();
      
      item.innerHTML = `
        <div class="ledger-item-left">
          <span class="ledger-user">${escapeHtml(bid.bidderName)}</span>
          <span class="ledger-time">${timeStr}</span>
        </div>
        <div class="ledger-amount">${formatCurrency(bid.amount)}</div>
      `;
      ledgerList.appendChild(item);
    });
  }

  // 4. Timer Logic
  function manageTimer(startTime, endTime) {
    if (timerInterval) clearInterval(timerInterval);

    if (!endTime) {
      timerText.textContent = "Waiting for first bid";
      timerDisplay.classList.remove('active', 'ending');
      enableBidding(true);
      return;
    }

    timerDisplay.classList.add('active');

    timerInterval = setInterval(() => {
      const now = getRealTime();
      
      // PRE-LAUNCH PHASE
      if (startTime && now < startTime) {
        const distance = startTime - now;
        enableBidding(false);
        timerDisplay.classList.remove('ending');
        
        const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((distance % (1000 * 60)) / 1000);
        
        timerText.textContent = `Starts in ${hours}h ${minutes}m ${seconds}s`;
        return;
      }
      
      // LIVE PHASE
      const distance = endTime - now;

      if (distance <= 0) {
        clearInterval(timerInterval);
        timerText.textContent = "Auction Ended";
        timerDisplay.classList.remove('active');
        timerDisplay.classList.add('ending');
        enableBidding(false);

        // Redirect to result page
        setTimeout(() => {
          window.location.href = `result.html?id=${productId}`;
        }, 2000);
      } else {
        enableBidding(true);
        // Calculate h, m, s
        const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((distance % (1000 * 60)) / 1000);

        timerText.textContent = `${hours}h ${minutes}m ${seconds}s`;

        if (distance < 30000) {
           timerDisplay.classList.add('ending');
        } else {
           timerDisplay.classList.remove('ending');
        }
      }
    }, 1000);
  }

  function enableBidding(enabled) {
    bidAmountInput.disabled = !enabled;
    bidBtn.disabled = !enabled;
  }

  // 5. Transaction Logic (Core Bidding Engine)
  if (bidForm) {
  bidForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentUserId) return;

    const bidVal = parseFloat(bidAmountInput.value);

    // Local Validation
    if (!localProductState) return;
    const currentPrice = localProductState.currentPrice || localProductState.basePrice;
    
    if (bidVal <= currentPrice) {
      showError("Bid must be higher than current price!");
      return;
    }

    // Balance Validation
    const isAdminOrAuctioneer = (currentUserRole === 'admin' || currentUserRole === 'auctioneer');
    if (!isAdminOrAuctioneer && bidVal > currentUserBalance) {
      showError(`Insufficient balance! Your balance is ${formatCurrency(currentUserBalance)}`);
      return;
    }

    if (localProductState.startTime && getRealTime() < localProductState.startTime) {
      showError("Auction hasn't started yet!");
      return;
    }

    if (localProductState.endTime && getRealTime() >= localProductState.endTime) {
      showError("Auction has ended.");
      return;
    }

    // Lock UI
    bidBtn.classList.add('btn--loading');
    bidBtn.disabled = true;

    try {
      await runTransaction(productRef, (product) => {
        if (product) {
          const now = getRealTime();
          
          // Verify start time
          if (product.startTime && now < product.startTime) {
            return; // Abort
          }

          // Verify end time
          if (product.endTime && now >= product.endTime) {
            return; // Abort
          }

          // Verify amount
          const pCurrent = product.currentPrice || product.basePrice;
          if (bidVal <= pCurrent) {
            return; // Abort
          }

          // Update Price
          product.currentPrice = bidVal;
          product.lastBidderId = currentUserId;

          // Always reset timer to exactly 60 seconds from now on every bid
          product.endTime = now + (60 * 1000);

          // Generate new bid key manually to append to bids object
          if (!product.bids) product.bids = {};
          const newBidRef = push(child(ref(db), `products/${productId}/bids`));
          
          product.bids[newBidRef.key] = {
            amount: bidVal,
            bidderName: currentUserName,
            timestamp: now
          };

          return product;
        }
        return product;
      });
      
      // Clear input on success (snapshot will update UI instantly)
      bidAmountInput.value = '';

    } catch (error) {
      console.error("Transaction failed:", error);
      showError("Bid failed to place. Please try again.");
    } finally {
      bidBtn.classList.remove('btn--loading');
    }
  });
  } // end bidForm null check

  // 6. Delete Auction Logic
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const confirmDelete = confirm("Are you sure you want to permanently delete this auction? This action cannot be undone.");
      if (confirmDelete) {
        try {
          isDeleting = true;
          deleteBtn.style.opacity = '0.5';
          deleteBtn.disabled = true;
          deleteBtn.textContent = "Deleting...";
          await remove(productRef);
          alert("Auction deleted successfully.");
          window.location.href = 'dashboard.html';
        } catch (error) {
          isDeleting = false;
          console.error("Error deleting auction:", error);
          alert("Failed to delete auction. Ensure you have the correct permissions.");
          deleteBtn.style.opacity = '1';
          deleteBtn.disabled = false;
          deleteBtn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width: 14px; height: 14px; margin-right: 6px;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Delete Auction
          `;
        }
      }
    });
  }
});
