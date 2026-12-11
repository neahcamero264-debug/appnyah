
// PWA installation and offline support
let deferredInstallPrompt = null;

const installButton = document.getElementById('installAppBtn');

function isAppInstalled() {
    return window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
}

if (installButton) {

    if (isAppInstalled()) {
        installButton.hidden = true;
    }

    // Detect when the browser allows installation
    window.addEventListener('beforeinstallprompt', (event) => {

        event.preventDefault();

        deferredInstallPrompt = event;

        installButton.hidden = false;
        installButton.textContent = '⬇ Install App';

    });

    // Install button click
    installButton.addEventListener('click', async () => {

        if (isAppInstalled()) {
            installButton.hidden = true;
            return;
        }

        if (deferredInstallPrompt) {

            deferredInstallPrompt.prompt();

            await deferredInstallPrompt.userChoice;

            deferredInstallPrompt = null;

            return;
        }

        // iPhone and iPad instructions
        const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

        if (isIOS) {

            alert(
                'To install: tap the Share button in Safari, then choose "Add to Home Screen".'
            );

        } else if (!window.isSecureContext) {

            alert(
                'Installation requires HTTPS or localhost. Upload your app to an HTTPS host, then try again.'
            );

        } else {

            alert(
                'Open your browser menu and choose "Install Student Study Planner" or "Add to Home screen".'
            );

        }

    });

}

// Detect successful installation
window.addEventListener('appinstalled', () => {

    deferredInstallPrompt = null;

    if (installButton) {
        installButton.hidden = true;
        installButton.textContent = '✓ App Installed';
    }

});

// Register service worker
if ('serviceWorker' in navigator && window.isSecureContext) {

    window.addEventListener('load', () => {

        navigator.serviceWorker.register('./service-worker.js')

            .catch((error) => {
                console.error(
                    'Service worker registration failed:',
                    error
                );
            });

    });

}
