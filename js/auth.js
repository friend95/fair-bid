import { auth, db } from './firebase-config.js';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  updatePassword
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, get, set, update } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// -- UI Helpers --
const showError = (msg) => {
  const errDiv = document.getElementById('error-msg');
  const errText = document.getElementById('error-text');
  if (errDiv && errText) {
    errText.textContent = msg;
    errDiv.classList.add('visible');
  }
};

const hideError = () => {
  const errDiv = document.getElementById('error-msg');
  if (errDiv) errDiv.classList.remove('visible');
};

const setBtnLoading = (btnId, isLoading) => {
  const btn = document.getElementById(btnId);
  if (btn) {
    if (isLoading) btn.classList.add('btn--loading');
    else btn.classList.remove('btn--loading');
  }
};

// -- Page Context --
const path = window.location.pathname;
const isIndex = path.endsWith('index.html') || path === '/' || path.endsWith('fairbid/') || path.endsWith('fairbid\\');
const isUserInfo = path.endsWith('user-info.html');

// -- Auth State Observer --
onAuthStateChanged(auth, async (user) => {
  if (user) {
    if (isUserInfo) {
      // Pre-fill email field
      const emailInput = document.getElementById('email');
      if (emailInput) emailInput.value = user.email || '';

      // Check if user has already completed profile
      try {
        const docRef = ref(db, 'users/' + user.uid);
        const docSnap = await get(docRef);
        if (docSnap.exists() && docSnap.val().isProfileComplete) {
          const data = docSnap.val();
          document.getElementById('name').value = data.name || '';
          document.getElementById('gender').value = data.gender || '';
          document.getElementById('contact').value = data.contact || '';
          document.getElementById('address').value = data.address || '';
          document.getElementById('street').value = data.street || '';
          document.getElementById('city').value = data.city || '';
          document.getElementById('state').value = data.state || '';
          document.getElementById('pincode').value = data.pincode || '';
          document.getElementById('save-btn').querySelector('.btn-text').textContent = 'Save Changes';
        } else {
          // If profile is not complete, pre-fill name from Google Auth if available
          const nameInput = document.getElementById('name');
          if (nameInput && !nameInput.value && user.displayName) {
            nameInput.value = user.displayName;
          }
        }
      } catch (err) {
        console.error("Error fetching user profile:", err);
      }
    } else if (isIndex) {
      // User is logged in and is on index page
      handleUserRedirection(user);
    }
  } else {
    // No user
    if (isUserInfo || path.endsWith('dashboard.html')) {
      window.location.href = 'index.html';
    }
  }
});

// Route user to user-info.html or dashboard.html
async function handleUserRedirection(user) {
  try {
    const userDocRef = ref(db, 'users/' + user.uid);
    const userDoc = await get(userDocRef);

    if (userDoc.exists()) {
      const data = userDoc.val();
      if (data.isProfileComplete) {
        window.location.href = 'dashboard.html';
      } else {
        window.location.href = 'user-info.html';
      }
    } else {
      // First time user logic
      await set(userDocRef, {
        email: user.email,
        photoURL: user.photoURL || null,
        isProfileComplete: false,
        role: 'user',
        balance: 1000,
        createdAt: new Date().toISOString()
      });
      window.location.href = 'user-info.html';
    }
  } catch (error) {
    console.error("Error checking user profile:", error);
    showError("Could not verify profile. Check console for details.");
    setBtnLoading('auth-btn', false);
    setBtnLoading('google-btn', false);
  }
}

// -- Index Page Logic (Login / Sign Up) --
if (isIndex) {
  const authForm = document.getElementById('auth-form');
  const googleBtn = document.getElementById('google-btn');
  const toggleLink = document.getElementById('toggle-auth-link');
  const authTitle = document.getElementById('auth-title');
  const authBtnText = document.querySelector('#auth-btn .btn-text');
  const toggleText = document.getElementById('toggle-text');

  let isSignUpMode = false;

  // Toggle Mode
  if (toggleLink) {
    toggleLink.addEventListener('click', (e) => {
      e.preventDefault();
      hideError();
      isSignUpMode = !isSignUpMode;

      if (isSignUpMode) {
        authTitle.textContent = "Sign Up";
        authBtnText.textContent = "Sign Up";
        toggleText.textContent = "Already have an account?";
        toggleLink.textContent = "Login";
      } else {
        authTitle.textContent = "Login";
        authBtnText.textContent = "Login";
        toggleText.textContent = "Don't have an account?";
        toggleLink.textContent = "Sign up";
      }
    });
  }

  // Email/Password Submit
  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError();
      const email = document.getElementById('email').value;
      const pass = document.getElementById('password').value;

      setBtnLoading('auth-btn', true);
      try {
        if (isSignUpMode) {
          await createUserWithEmailAndPassword(auth, email, pass);
        } else {
          await signInWithEmailAndPassword(auth, email, pass);
        }
      } catch (error) {
        setBtnLoading('auth-btn', false);
        let errorMsg = error.message;
        if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
          errorMsg = "Invalid email or password.";
        } else if (error.code === 'auth/email-already-in-use') {
          errorMsg = "This email is already registered.";
        } else if (error.code === 'auth/weak-password') {
          errorMsg = "Password should be at least 6 characters.";
        }
        showError(errorMsg);
      }
    });
  }

  // Google Sign-In
  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      hideError();
      setBtnLoading('google-btn', true);
      const provider = new GoogleAuthProvider();
      try {
        await signInWithPopup(auth, provider);
      } catch (error) {
        setBtnLoading('google-btn', false);
        if (error.code !== 'auth/popup-closed-by-user') {
          showError("Google sign-in failed: " + error.message);
        }
      }
    });
  }
}

// -- User Info Page Logic --
if (isUserInfo) {
  const userInfoForm = document.getElementById('user-info-form');

  if (userInfoForm) {
    userInfoForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError();
      setBtnLoading('save-btn', true);

      const user = auth.currentUser;
      if (!user) {
        showError("You must be logged in to save details.");
        setBtnLoading('save-btn', false);
        return;
      }

      const name = document.getElementById('name').value;
      const gender = document.getElementById('gender').value;
      const contact = document.getElementById('contact').value;
      const address = document.getElementById('address').value;
      const street = document.getElementById('street').value;
      const city = document.getElementById('city').value;
      const state = document.getElementById('state').value;
      const pincode = document.getElementById('pincode').value;
      const newPasswordInput = document.getElementById('new-password');
      const newPassword = newPasswordInput ? newPasswordInput.value : '';

      try {
        if (newPassword && newPassword.length >= 6) {
          try {
            await updatePassword(user, newPassword);
          } catch (passErr) {
            console.warn("Could not update auth password (might require recent login):", passErr);
            if (passErr.code === 'auth/requires-recent-login') {
               showError("Please log in again to set a new password.");
               setBtnLoading('save-btn', false);
               return;
            }
          }
        }

        const userDocRef = ref(db, 'users/' + user.uid);

        // Use update to preserve existing fields like 'role'
        const updates = {
          email: user.email,
          name,
          gender,
          contact,
          address,
          street,
          city,
          state,
          pincode,
          isProfileComplete: true,
          updatedAt: new Date().toISOString()
        };

        if (newPassword && newPassword.length >= 6) {
          updates.hasCustomPassword = true;
        }

        await update(userDocRef, updates);

        // Success
        setBtnLoading('save-btn', false);
        const errDiv = document.getElementById('error-msg');
        const errText = document.getElementById('error-text');
        errDiv.classList.remove('error-message');
        errDiv.classList.add('success-message');
        errDiv.classList.add('visible');
        errText.textContent = "Profile updated successfully!";
        setTimeout(() => {
          errDiv.classList.remove('visible');
          errDiv.classList.add('error-message');
          errDiv.classList.remove('success-message');
          window.location.href = 'dashboard.html';
        }, 1000);

      } catch (error) {
        console.error("Error saving profile:", error);
        showError("Failed to save details: " + error.message);
        setBtnLoading('save-btn', false);
      }
    });
  }
}
