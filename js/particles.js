// 0. Interactive 3D Particle Background
// Place this inside a DOMContentLoaded event listener or call after the canvas element has rendered
document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('particle-canvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        let width, height;
        let particles = [];
        let mouse = { x: null, y: null, radius: 200 };

        const resize = () => {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
            initParticles();
        };

        window.addEventListener('resize', resize);
        window.addEventListener('mousemove', (e) => {
            mouse.x = e.x;
            mouse.y = e.y;
        });
        window.addEventListener('mouseout', () => {
            mouse.x = null;
            mouse.y = null;
        });

        class Particle {
            constructor() {
                this.x = Math.random() * width;
                this.y = Math.random() * height;
                this.z = Math.random() * 1.5 + 0.5; // Smaller, more precise dots
                this.baseX = this.x;
                this.baseY = this.y;
                this.density = (Math.random() * 20) + 1;
                this.color = Math.random() > 0.5 ? 'rgba(37, 99, 235, 0.6)' : 'rgba(147, 51, 234, 0.6)'; // Slightly more opaque
            }

            draw() {
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.z, 0, Math.PI * 2);
                ctx.closePath();
                ctx.fill();
            }

            update() {
                // Return to base position
                let dx = mouse.x - this.x;
                let dy = mouse.y - this.y;
                let distance = Math.sqrt(dx * dx + dy * dy);
                
                // Repel from mouse smoothly
                if (mouse.x != null && distance < mouse.radius) {
                    let forceDirectionX = dx / distance;
                    let forceDirectionY = dy / distance;
                    let maxDistance = mouse.radius;
                    let force = (maxDistance - distance) / maxDistance;
                    let directionX = forceDirectionX * force * this.density;
                    let directionY = forceDirectionY * force * this.density;

                    this.x -= directionX * 0.5; // Smoother push
                    this.y -= directionY * 0.5;
                } else {
                    if (this.x !== this.baseX) {
                        let dx = this.x - this.baseX;
                        this.x -= dx / 15; // Snappier return
                    }
                    if (this.y !== this.baseY) {
                        let dy = this.y - this.baseY;
                        this.y -= dy / 15;
                    }
                }

                // Smooth drift
                this.baseX += Math.sin(Date.now() / 8000 * this.density) * 0.15;
                this.baseY += Math.cos(Date.now() / 8000 * this.density) * 0.15;

                ctx.fillStyle = this.color;
                this.draw();
            }
        }

        const initParticles = () => {
            particles = [];
            // Higher density of particles for a more intricate web
            let numberOfParticles = (width * height) / 5500;
            if (numberOfParticles > 350) numberOfParticles = 350; // Cap
            
            for (let i = 0; i < numberOfParticles; i++) {
                particles.push(new Particle());
            }
        };

        const animateParticles = () => {
            ctx.clearRect(0, 0, width, height);
            
            // Draw connections - intricate spiderweb
            ctx.lineWidth = 0.5; // Thinner, more precise lines
            for (let a = 0; a < particles.length; a++) {
                for (let b = a; b < particles.length; b++) {
                    let dx = particles[a].x - particles[b].x;
                    let dy = particles[a].y - particles[b].y;
                    let distance = dx * dx + dy * dy;
                    
                    // Slightly shorter connection distance for a tighter web
                    if (distance < (canvas.width / 12) * (canvas.height / 12)) {
                        let opacityValue = 1 - (distance / 25000); // Fades out smoother
                        if (opacityValue > 0) {
                            ctx.strokeStyle = `rgba(148, 163, 184, ${opacityValue * 0.25})`; // Cool slate gray tint
                            ctx.beginPath();
                            ctx.moveTo(particles[a].x, particles[a].y);
                            ctx.lineTo(particles[b].x, particles[b].y);
                            ctx.stroke();
                        }
                    }
                }
            }

            for (let i = 0; i < particles.length; i++) {
                particles[i].update();
            }
            requestAnimationFrame(animateParticles);
        };

        resize();
        animateParticles();
    }
});
