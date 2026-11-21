FROM nodered/node-red:4.1.0@sha256:da6ac47cce14ed8df7ceddc8a15c8f4c0a41e0836c4d6e68e7a6a82329305a6b

# Install in the application directory, which remains visible under the /data bind mount.
USER node-red
WORKDIR /usr/src/node-red
RUN npm install --no-save --no-audit --no-fund \
    node-red-contrib-mongodb3@2.0.1 node-red-dashboard@3.6.6 mongodb@6.21.0
COPY settings.js /opt/rainroute/settings.js
