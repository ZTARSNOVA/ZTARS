document.addEventListener('DOMContentLoaded', function () {

    const navToggle = document.getElementById('navToggle');
    const navMobileMenu = document.getElementById('navMobileMenu');
    const floatingNav = document.getElementById('floatingNav');

    // Toggle menú móvil
    navToggle.addEventListener('click', function () {
        this.classList.toggle('active');
        navMobileMenu.classList.toggle('show');
    });

    // Cerrar menú al hacer clic en un enlace
    const mobileLinks = document.querySelectorAll('.nav-mobile-links a');
    mobileLinks.forEach(link => {
        link.addEventListener('click', function () {
            navToggle.classList.remove('active');
            navMobileMenu.classList.remove('show');
        });
    });

    // Cerrar menú al hacer clic fuera
    document.addEventListener('click', function (e) {
        if (!floatingNav.contains(e.target)) {
            navToggle.classList.remove('active');
            navMobileMenu.classList.remove('show');
        }
    });

    // Efecto de scroll: reducir tamaño al hacer scroll
    let lastScroll = 0;
    window.addEventListener('scroll', function () {
        const currentScroll = window.pageYOffset;

        if (currentScroll > 50) {
            floatingNav.style.top = '10px';
            document.querySelector('.nav-container').style.padding = '8px 16px';
        } else {
            floatingNav.style.top = '20px';
            document.querySelector('.nav-container').style.padding = '10px 20px';
        }

        lastScroll = currentScroll;
    });
});