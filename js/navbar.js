import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// Typing Animation Loop for Dashboard
let typingTimeout = null;
function startTypingAnimation(element, text) {
  if (typingTimeout) clearTimeout(typingTimeout);
  let i = 0;
  let isDeleting = false;

  function loop() {
    // Industry finish: realistic human-like typing speed variation
    let currentSpeed = isDeleting ? 30 : 80 + Math.random() * 60;

    if (!isDeleting && i <= text.length) {
      element.innerHTML = text.substring(0, i) + '<span class="type-cursor">|</span>';
      i++;
    } else if (isDeleting && i >= 0) {
      element.innerHTML = text.substring(0, i) + '<span class="type-cursor">|</span>';
      i--;
    } else {
      isDeleting = !isDeleting;
      // Pause longer when text is fully typed, shorter when deleted
      currentSpeed = isDeleting ? 3500 : 800;
    }
    
    typingTimeout = setTimeout(loop, currentSpeed);
  }
  loop();
}

document.addEventListener('DOMContentLoaded', () => {
  const usernameDisplay = document.getElementById('username-display');
  const balancePill = document.querySelector('.balance-pill');
  const createBtn = document.getElementById('create-auction-btn');
  
  // Dropdown Logic
  const dropdownToggle = document.getElementById('user-dropdown-toggle');
  const logoutBtn = document.getElementById('logout-btn');

  if (dropdownToggle) {
    dropdownToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownToggle.classList.toggle('open');
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (!dropdownToggle.contains(e.target)) {
        dropdownToggle.classList.remove('open');
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await signOut(auth);
        window.location.href = 'index.html';
      } catch (error) {
        console.error("Logout failed:", error);
      }
    });
  }

  // Auth & User Info
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      try {
        const userRef = ref(db, 'users/' + user.uid);
        const snapshot = await get(userRef);
        
        if (snapshot.exists()) {
          const userData = snapshot.val();
          if (usernameDisplay) usernameDisplay.textContent = userData.name || 'User';
          
          const dashboardGreeting = document.getElementById('dashboard-greeting');
          if (dashboardGreeting) {
            const nameToType = userData.name || 'User';
            dashboardGreeting.innerHTML = `Welcome back, <span id="typing-name" class="highlight-name"></span>`;
            const typingElement = document.getElementById('typing-name');
            startTypingAnimation(typingElement, nameToType);
          }
          
          const dropdownUsername = document.getElementById('dropdown-username');
          if (dropdownUsername) dropdownUsername.textContent = userData.name || 'User';
          
          const userAvatar = document.querySelector('.user-avatar');
          const photoURL = userData.photoURL || user.photoURL;
          if (userAvatar && photoURL) {
            const img = document.createElement('img');
            img.src = photoURL;
            img.alt = 'Profile';
            img.style.cssText = 'width: 100%; height: 100%; border-radius: 50%; object-fit: cover;';
            userAvatar.innerHTML = '';
            userAvatar.appendChild(img);
          }
          
          // Role check for Admin features
          if (userData.role === 'admin' || userData.role === 'auctioneer') {
             if (createBtn) createBtn.style.display = 'inline-flex';
             const mobileCreateBtn = document.getElementById('mobile-create-auction-btn');
             if (mobileCreateBtn) mobileCreateBtn.style.display = 'flex';
             
              if (balancePill) {
               balancePill.innerHTML = '<span style="font-size: 1.2em; margin-right: 4px;">∞</span> Unlimited <span style="font-size: 0.75em; margin-left: 4px; opacity: 0.9; text-transform: uppercase; letter-spacing: 0.5px;">[Testing]</span>';
               balancePill.style.background = 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)';
               balancePill.style.color = '#fff';
               balancePill.style.border = 'none';
               balancePill.style.boxShadow = '0 4px 10px rgba(245, 158, 11, 0.3)';
               balancePill.style.display = 'inline-flex';
               balancePill.style.alignItems = 'center';
               balancePill.style.whiteSpace = 'nowrap';
               balancePill.style.padding = '6px 16px';
             }
          } else {
             if (balancePill) {
               balancePill.textContent = `Balance: ₹ ${userData.balance || 1000}`;
             }
          }
        } else {
          if (usernameDisplay) usernameDisplay.textContent = 'User';
        }
      } catch (err) {
        console.error("Error fetching user data:", err);
        if (usernameDisplay) usernameDisplay.textContent = 'User';
      }
    } else {
      // If not on login/signup page, redirect to login
      if (!window.location.pathname.includes('index.html')) {
        window.location.href = 'index.html';
      }
    }
  });
});
