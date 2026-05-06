import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { ref, push, set, get } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

// -- UI Helpers --
const showError = (msg) => {
  const errDiv = document.getElementById('error-msg');
  const errText = document.getElementById('error-text');
  const succDiv = document.getElementById('success-msg');
  if(succDiv) succDiv.classList.remove('visible');
  if(errDiv && errText) {
    errText.textContent = msg;
    errDiv.classList.add('visible');
  }
};

const showSuccess = (msg) => {
  const succDiv = document.getElementById('success-msg');
  const succText = document.getElementById('success-text');
  const errDiv = document.getElementById('error-msg');
  if(errDiv) errDiv.classList.remove('visible');
  if(succDiv && succText) {
    succText.textContent = msg;
    succDiv.classList.add('visible');
  }
};

const hideMessages = () => {
  const errDiv = document.getElementById('error-msg');
  const succDiv = document.getElementById('success-msg');
  if(errDiv) errDiv.classList.remove('visible');
  if(succDiv) succDiv.classList.remove('visible');
};

const setBtnLoading = (btnId, isLoading) => {
  const btn = document.getElementById(btnId);
  if(btn) {
    if(isLoading) btn.classList.add('btn--loading');
    else btn.classList.remove('btn--loading');
  }
};

// Cloudinary Configuration
const CLOUDINARY_URL = "https://api.cloudinary.com/v1_1/drmh6a0jf/image/upload";
const UPLOAD_PRESET = "fairbids";

document.addEventListener('DOMContentLoaded', () => {
  const productForm = document.getElementById('product-form');
  const imageFileInput = document.getElementById('imageFiles');
  const imagePreviewContainer = document.getElementById('imagePreviewContainer');
  const fileUploadText = document.querySelector('.file-upload-text');
  const ownerIdInput = document.getElementById('ownerId');

  const isGroupAuctionCb = document.getElementById('isGroupAuction');
  const groupAuctionFields = document.getElementById('groupAuctionFields');

  if (isGroupAuctionCb) {
    isGroupAuctionCb.addEventListener('change', (e) => {
      if (e.target.checked) {
        groupAuctionFields.style.display = 'block';
      } else {
        groupAuctionFields.style.display = 'none';
      }
    });
  }

  // Pre-fill owner ID if user is authenticated and set dynamic title
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      if (ownerIdInput && !ownerIdInput.value) {
        ownerIdInput.value = user.uid;
      }
      
      // Dynamic Title based on role
      try {
        const userRef = ref(db, 'users/' + user.uid);
        const snapshot = await get(userRef);
        if (snapshot.exists()) {
          const role = snapshot.val().role;
          const dashboardTitle = document.getElementById('dashboard-title');
          if (dashboardTitle) {
            if (role === 'auctioneer') {
              dashboardTitle.textContent = 'Auctioneer Dashboard';
            } else if (role === 'admin') {
              dashboardTitle.textContent = 'Admin Dashboard';
            } else {
              dashboardTitle.textContent = 'Dashboard';
            }
          }
        }
      } catch (err) {
        console.error("Error fetching role for title:", err);
      }
    }
  });

  // Handle Multiple Image Selection & Previews
  let selectedFiles = [];
  if (imageFileInput) {
    imageFileInput.addEventListener('change', (e) => {
      const files = Array.from(e.target.files);
      
      if (files.length > 10) {
        showError("Maximum 10 images allowed.");
        imageFileInput.value = '';
        return;
      }

      selectedFiles = [];
      imagePreviewContainer.innerHTML = ''; // Clear previous previews
      imagePreviewContainer.style.display = 'flex';

      let valid = true;

      files.forEach(file => {
        if (file.size > 5 * 1024 * 1024) {
           showError(`File ${file.name} exceeds 5MB limit.`);
           valid = false;
        } else {
           selectedFiles.push(file);
           
           const reader = new FileReader();
           reader.onload = (e) => {
             const img = document.createElement('img');
             img.src = e.target.result;
             img.style.width = '60px';
             img.style.height = '60px';
             img.style.objectFit = 'cover';
             img.style.borderRadius = 'var(--radius-sm)';
             img.style.border = '1px solid var(--border)';
             imagePreviewContainer.appendChild(img);
           };
           reader.readAsDataURL(file);
        }
      });

      if (!valid) {
        imageFileInput.value = '';
        selectedFiles = [];
        imagePreviewContainer.innerHTML = '';
        imagePreviewContainer.style.display = 'none';
        fileUploadText.textContent = "Choose images (Max 10)";
        return;
      }

      if (selectedFiles.length > 0) {
        fileUploadText.textContent = `${selectedFiles.length} image(s) selected`;
        hideMessages();
      } else {
        imagePreviewContainer.style.display = 'none';
        fileUploadText.textContent = "Choose images (Max 10)";
      }
    });
  }

  // Handle Form Submission
  if (productForm) {
    productForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideMessages();
      setBtnLoading('upload-btn', true);

      const productName = document.getElementById('productName').value;
      const description = document.getElementById('description').value;
      const basePrice = parseFloat(document.getElementById('basePrice').value);
      const launchTimeValue = parseFloat(document.getElementById('launchTime').value || 1);
      const launchTimeUnit = document.getElementById('launchTimeUnit').value;
      const category = document.getElementById('category').value;
      const ownerId = document.getElementById('ownerId').value;
      
      const isGroupAuction = isGroupAuctionCb && isGroupAuctionCb.checked;
      const lotSize = isGroupAuction ? parseInt(document.getElementById('lotSize').value || 2) : null;
      const bundleDetails = isGroupAuction ? document.getElementById('bundleDetails').value : null;

      if (selectedFiles.length === 0) {
        showError("Please select at least one image to upload.");
        setBtnLoading('upload-btn', false);
        return;
      }

      try {
        // Step 1: Upload Multiple Images to Cloudinary
        const uploadPromises = selectedFiles.map(async (file) => {
          const formData = new FormData();
          formData.append('file', file);
          formData.append('upload_preset', UPLOAD_PRESET);

          const cloudinaryResponse = await fetch(CLOUDINARY_URL, {
            method: 'POST',
            body: formData
          });

          if (!cloudinaryResponse.ok) {
            throw new Error(`Cloudinary upload failed: ${cloudinaryResponse.statusText}`);
          }

          const cloudinaryData = await cloudinaryResponse.json();
          return cloudinaryData.secure_url;
        });

        const imageUrls = await Promise.all(uploadPromises);
        const imageUrl = imageUrls[0]; // fallback for backward compatibility

        // Step 2: Save to Realtime Database
        const now = new Date().getTime();
        const multiplier = launchTimeUnit === 'seconds' ? 1000 : (60 * 1000);
        const startTime = now + (launchTimeValue * multiplier); // Pre-launch phase ends here
        const endTime = startTime + (60 * 1000); // 1 min bidding phase after launch
        
        const productData = {
          productName,
          description,
          basePrice,
          ownerId,
          category,
          imageUrl,
          imageUrls,
          isGroupAuction,
          lotSize,
          bundleDetails,
          status: 'upcoming',
          createdAt: now,
          startTime: startTime,
          endTime: endTime
        };

        const newProductRef = push(ref(db, "products"));
        await set(newProductRef, productData);

        // Step 3: Handle Success
        showSuccess(`Product created successfully!`);
        productForm.reset();
        imagePreviewContainer.innerHTML = '';
        imagePreviewContainer.style.display = 'none';
        fileUploadText.textContent = "Choose images (Max 10)";
        selectedFiles = [];
        if (isGroupAuctionCb) {
          isGroupAuctionCb.checked = false;
          groupAuctionFields.style.display = 'none';
        }

        // Re-fill owner ID
        if (auth.currentUser) {
           ownerIdInput.value = auth.currentUser.uid;
        }

      } catch (error) {
        console.error("Error creating product:", error);
        showError("Failed to create product: " + error.message);
      } finally {
        setBtnLoading('upload-btn', false);
      }
    });
  }
});
