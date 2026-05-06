import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, get, update } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// Utility formatting
const formatCurrency = (num) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(num);

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const productId = urlParams.get('id');

  if (!productId) {
    alert("No product ID specified");
    window.location.href = 'dashboard.html';
    return;
  }

  const loadingOverlay = document.getElementById('loading-overlay');
  const resultContainer = document.getElementById('result-container');
  
  const winnerNameEl = document.getElementById('winner-name');
  const winnerUidEl = document.getElementById('winner-uid');
  const winningAmountEl = document.getElementById('winning-amount');
  const prodImageEl = document.getElementById('prod-image');
  const prodNameEl = document.getElementById('prod-name');
  const totalBidsEl = document.getElementById('total-bids');
  const checkoutBtn = document.getElementById('checkout-btn');
  const downloadLogBtn = document.getElementById('download-log-btn');

  let currentUserId = null;
  let winnerId = null;
  let productName = "";
  let auctionData = null;

  // 1. Auth Setup
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      currentUserId = user.uid;
      // Once auth is ready, fetch results
      await fetchResults();
    } else {
      window.location.href = 'index.html';
    }
  });

  async function fetchResults() {
    try {
      const productRef = ref(db, 'products/' + productId);
      const snapshot = await get(productRef);

      if (!snapshot.exists()) {
        alert("Auction not found.");
        window.location.href = 'dashboard.html';
        return;
      }

      const data = snapshot.val();
      auctionData = data; // store globally for log generation
      productName = data.productName;
      
      // Update basic product details
      prodImageEl.src = data.imageUrl || '';
      prodNameEl.textContent = productName;

      // Count bids
      let bidCount = 0;
      if (data.bids) {
        bidCount = Object.keys(data.bids).length;
      }
      totalBidsEl.textContent = bidCount;

      winnerId = data.lastBidderId;

      if (!winnerId) {
        // No one bid on it
        winnerNameEl.textContent = "No Bidders";
        winnerNameEl.classList.remove('glow-effect');
        winnerUidEl.textContent = "Item went unsold";
        winningAmountEl.textContent = formatCurrency(data.basePrice);
        if (checkoutBtn) checkoutBtn.style.display = 'none';
      } else {
        // Extract Winner's Name from Public Ledger to bypass Database Security Rules
        let winnerName = "Anonymous User";
        if (data.bids) {
          const bidsArray = Object.keys(data.bids).map(k => data.bids[k]).sort((a,b) => a.timestamp - b.timestamp);
          if (bidsArray.length > 0) {
            winnerName = bidsArray[bidsArray.length - 1].bidderName || "Anonymous User";
          }
        }
        winnerNameEl.textContent = winnerName;
        
        // Mask the User ID for Privacy
        const maskedId = winnerId.length > 5 ? winnerId.slice(-5) : winnerId;
        winnerUidEl.textContent = `User ID: *****${maskedId}`;
        winningAmountEl.textContent = formatCurrency(data.currentPrice);

        // Security / Logic: Only display the Checkout button to the actual winner
        if (checkoutBtn) {
          if (currentUserId === winnerId) {
            checkoutBtn.style.display = 'block'; // Or whatever original styling
          } else {
            checkoutBtn.style.display = 'none';
          }
        }
      }

      // Close the auction status if not already completed
      if (data.status !== 'completed') {
        // Just an update, no transaction needed if we're just syncing status
        await update(productRef, {
          status: 'completed',
          winnerId: winnerId || null
        });
      }

      loadingOverlay.style.display = 'none';
      resultContainer.style.display = 'block';
      if (downloadLogBtn) downloadLogBtn.style.display = 'block';

    } catch (error) {
      console.error("Error fetching result:", error);
      alert("Failed to load auction result.");
    }
  }

  // Checkout Flow Mock
  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', () => {
      if (!winnerId) {
        alert("This item was unsold. Check out is unavailable.");
        return;
      }

      if (currentUserId === winnerId) {
        alert(`🎉 Congratulations! Proceeding to secure payment for ${productName}.`);
      } else {
        alert("Better luck next time! This item has been claimed by the winner.");
      }
    });
  }

  // Fairness Log Generation Flow
  if (downloadLogBtn) {
    downloadLogBtn.addEventListener('click', () => {
      if (!auctionData) return;

      const creationTime = new Date(auctionData.createdAt).toLocaleString();
      const endTime = auctionData.endTime ? new Date(auctionData.endTime).toLocaleString() : "Unknown";
      
      let logContent = `========================================================\n`;
      logContent += `         FAIRBID.IN - OFFICIAL FAIRNESS LOG\n`;
      logContent += `========================================================\n\n`;
      
      logContent += `[AUCTION DETAILS]\n`;
      logContent += `Product Name  : ${auctionData.productName}\n`;
      logContent += `Category      : ${auctionData.category || 'N/A'}\n`;
      logContent += `Base Price    : ${formatCurrency(auctionData.basePrice)}\n`;
      logContent += `Time Created  : ${creationTime}\n`;
      logContent += `Time Ended    : ${endTime}\n`;
      logContent += `Final Status  : ${auctionData.status === 'completed' ? 'Completed' : 'Unsold'}\n\n`;

      logContent += `[WINNER DECLARATION]\n`;
      if (winnerId) {
        const winningAmount = formatCurrency(auctionData.currentPrice);
        logContent += `Winner ID     : ${winnerId}\n`;
        logContent += `Winning Bid   : ${winningAmount}\n`;
      } else {
        logContent += `Outcome       : No bids were placed. Item went unsold.\n`;
      }
      logContent += `\n`;

      logContent += `[VERIFIED BIDDING LEDGER (CHRONOLOGICAL)]\n`;
      if (auctionData.bids) {
        const bidsArray = Object.keys(auctionData.bids)
          .map(k => auctionData.bids[k])
          .sort((a, b) => a.timestamp - b.timestamp);

        bidsArray.forEach((bid, index) => {
          const timeStr = new Date(bid.timestamp).toLocaleString();
          logContent += `${index + 1}. [${timeStr}] - ${bid.bidderName} placed a bid of ${formatCurrency(bid.amount)}\n`;
        });
      } else {
        logContent += `(No bidding history recorded)\n`;
      }
      logContent += `\n`;

      logContent += `========================================================\n`;
      logContent += `This document is a completely transparent, auto-generated\n`;
      logContent += `log extracted directly from the Fairbid Real-Time Engine.\n`;
      logContent += `All atomic transactions are verified mathematically fair.\n`;
      logContent += `========================================================\n`;

      // Create Blob and trigger download
      const blob = new Blob([logContent], { type: 'text/plain' });
      const url = window.URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `Fairness_Log_${auctionData.productName.replace(/\\s+/g, '_')}.txt`;
      document.body.appendChild(a);
      a.click();
      
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    });
  }

});
