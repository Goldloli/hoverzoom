var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'spotify',
    version:'0.1',
    prepareImgLinks:function (callback) {

        const pluginName = this.name;
        var access_token = undefined;

        // cache for images urls
        var HZspotify = sessionStorage.getItem('HZspotify');
        if (HZspotify == null) {
            HZspotify = {};
            HZspotify.artists = {};
            HZspotify.albums = {};
            HZspotify.playlists = {};
            HZspotify.users = {};
            HZspotify.shows = {};
            HZspotify.episodes = {};
        } else {
            HZspotify = JSON.parse(HZspotify);
        }

        // Covers of tracks, albums, artists, playlists and podcasts embed their size in the url, so the
        // full-size image derives from the thumbnail, without access token nor API call:
        // thumbnail: https://i.scdn.co/image/ab67616d00004851ffe6955b65d9425f0cce4472 (64px)
        // full size: https://i.scdn.co/image/ab67616d0000b273ffe6955b65d9425f0cce4472 (640px)
        const fullSizeCodes = {
            ab67616d: ['0000b273'],              // track & album covers
            ab676161: ['0000e5eb'],              // artist images
            ab67706f: ['00000004', '00000003'],  // playlist covers (1280px, else 640px)
            ab676563: ['0000eeee'],              // episode covers
            ab676663: ['0000382d']               // show covers
        };
        const reCover = /^https?:\/\/i\.scdn\.co\/image\/([0-9a-f]{8})([0-9a-f]{8})([0-9a-f]{24})/i;

        function fullSizeSrc(img) {
            const m = (img.currentSrc || img.src).match(reCover);
            const codes = m && fullSizeCodes[m[1]];
            // unknown image type, or largest rendition already displayed
            if (!codes || m[2] === codes[0]) return undefined;
            return codes.map((code) => `https://i.scdn.co/image/${m[1]}${code}${m[3]}`);
        }

        // Cards put a transparent click layer on top of their cover, so the event target is seldom the
        // image itself: find the cover of the block that received the event, provided the pointer is on it.
        function coverUnderPointer(e) {
            let block = e.target;
            while (block && block.nodeType === 1) {
                const covers = block.querySelectorAll('img[src*="i.scdn.co/image/"]');
                if (covers.length) {
                    // a block holding several covers cannot be tagged without zooming on a cover's neighbours
                    const srcs = covers.length === 1 && fullSizeSrc(covers[0]);
                    const r = covers[0].getBoundingClientRect();
                    if (srcs && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) {
                        return { block: block, srcs: srcs };
                    }
                    return undefined;
                }
                block = block.parentNode;
            }
            return undefined;
        }

        // Capture phase, so that the cover is tagged before core handles the same mousemove
        const self = this;
        if (self._onCaptureMove) document.removeEventListener('mousemove', self._onCaptureMove, true);
        self._onCaptureMove = function (e) {
            const cover = coverUnderPointer(e);
            const block = cover && cover.block;
            if (self._block && self._block !== block) self._block.classList.remove('hoverZoomLink');
            self._block = block;
            if (!cover) return;

            const data = $(block).data();
            if (!data.hoverZoomSrc || data.hoverZoomSrc[0] !== cover.srcs[0]) {
                data.hoverZoomSrc = cover.srcs;
                data.hoverZoomSrcIndex = 0;
            }
            block.classList.add('hoverZoomLink');
        };
        document.addEventListener('mousemove', self._onCaptureMove, true);

        function getImageAlbum(link, url, albumId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                var sources = j.data.albumUnion.coverArt.sources;
                                                sources = sources.sort(sortWidth);
                                                const imgUrl = sources[0].url;
                                                const artist = j.data.albumUnion.artists.items[0]?.profile.name;
                                                const album = j.data.albumUnion?.name;
                                                const year = j.data.albumUnion?.date.isoString;
                                                const caption = `${album} - ${year} - ${artist}`;

                                                HZspotify.albums[albumId] = { 'url':imgUrl, 'caption':caption };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, caption);
                                            } catch { return undefined; }
                                       }
            );
        }

        function getImageArtist(link, url, artistId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                var sources = j.data.artistUnion.visuals.avatarImage.sources;
                                                sources = sources.sort(sortWidth);
                                                const imgUrl = sources[0].url;
                                                const artist = j.data.artistUnion.profile.name;

                                                HZspotify.artists[artistId] = { 'url':imgUrl, 'caption':artist };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, artist);
                                            } catch { return undefined; }
                                       }
            );
        }

        function getImagePlaylist(link, url, playlistId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                var sources = j.data.playlistV2.images.items[0].sources;
                                                sources = sources.sort(sortWidth);
                                                const imgUrl = sources[0].url;
                                                const name = j.data.playlistV2.name;

                                                HZspotify.playlists[playlistId] = { 'url':imgUrl, 'caption':name };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, name);
                                            } catch { return undefined; }
                                       }
            );
        }

        function getImageUser(link, url, userId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                const imgUrl = j.image_url;
                                                const name = j.name;

                                                HZspotify.users[userId] = { 'url':imgUrl, 'caption':name };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, name);
                                            } catch { return undefined; }
                                       }
            );
        }

        function getImageEpisode(link, url, episodeId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                var sources = j.data.episodeUnionV2.coverArt.sources;
                                                sources = sources.sort(sortWidth);
                                                const imgUrl = sources[0].url;
                                                const name = j.data.episodeUnionV2.name;

                                                HZspotify.episodes[episodeId] = { 'url':imgUrl, 'caption':name };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, name);
                                            } catch { return undefined; }
                                       }
            );
        }

        function getImageShow(link, url, showId) {
            chrome.runtime.sendMessage({action:'ajaxGet',
                                        url:url,
                                        headers:[{"header":"authorization", "value":"Bearer " + access_token}]
                                       }, function (response) {
                                            if (response == null) { return; }

                                            try {
                                                const j = JSON.parse(response);
                                                var sources = j.data.podcastUnionV2.coverArt.sources;
                                                sources = sources.sort(sortWidth);
                                                const imgUrl = sources[0].url;
                                                const name = j.data.podcastUnionV2.name;

                                                HZspotify.shows[showId] = { 'url':imgUrl, 'caption':name };
                                                sessionStorage.setItem('HZspotify', JSON.stringify(HZspotify));
                                                displayPic(link, imgUrl, name);
                                            } catch { return undefined; }
                                       }
            );
        }

        function sortWidth(a, b) {
            if (a.width < b.width) return 1;
            if (a.width > b.width) return -1;
            return 0;
        }

        function displayPic(link, imgUrl, caption) {
            link.data().hoverZoomSrc = [imgUrl];
            link.data().hoverZoomCaption = caption;
            callback(link, pluginName);
            // Cover is displayed iff the cursor is still over the image
            if (link.data().hoverZoomMouseOver)
                hoverZoom.displayPicFromElement(link);
        }

        // albums images
        // https://open.spotify.com/intl-fr/album/2YJGDCF7Qbn6lKPRjROnlo
        $('a[href*="/album/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var albumId = undefined;
            const href = this.href;
            const re = /\/(album)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            albumId = m[2];

            const album = HZspotify.albums[albumId]; // reuse cached data
            if (album) {
                displayPic(link, album.url, album.caption);
                return;
            }

            const urlAlbum = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=getAlbum&variables=%7B%22uri%22%3A%22spotify%3Aalbum%3A${albumId}%22%2C%22locale%22%3A%22intl-fr%22%2C%22offset%22%3A0%2C%22limit%22%3A50%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%22469874edcad37b7a379d4f22f0083a49ea3d6ae097916120d9bbe3e36ca79e9d%22%7D%7D`;
            getImageAlbum(link, urlAlbum, albumId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // artists images
        // https://open.spotify.com/intl-fr/artist/0VJIBKdqJygrupAxpSTk7q
        $('a[href*="/artist/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var artistId = undefined;
            const href = this.href;
            const re = /\/(artist)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            artistId = m[2];

            const artist = HZspotify.artists[artistId]; // reuse cached data
            if (artist) {
                displayPic(link, artist.url, artist.caption);
                return;
            }

            const urlArtist = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=queryArtistOverview&variables=%7B%22uri%22%3A%22spotify%3Aartist%3A${artistId}%22%2C%22locale%22%3A%22intl-fr%22%2C%22includePrerelease%22%3Atrue%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%22da986392124383827dc03cbb3d66c1de81225244b6e20f8d78f9f802cc43df6e%22%7D%7D`;
            getImageArtist(link, urlArtist, artistId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // playlists images
        // https://open.spotify.com/playlist/37i9dQZF1DZ06evO0jmCg8
        $('a[href*="/playlist/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var playlistId = undefined;
            const href = this.href;
            const re = /\/(playlist)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            playlistId = m[2];

            const playlist = HZspotify.playlists[playlistId]; // reuse cached data
            if (playlist) {
                displayPic(link, playlist.url, playlist.caption);
                return;
            }

            const urlPlaylist = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=fetchPlaylist&variables=%7B%22uri%22%3A%22spotify%3Aplaylist%3A${playlistId}%22%2C%22offset%22%3A0%2C%22limit%22%3A25%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%2291d4c2bc3e0cd1bc672281c4f1f59f43ff55ba726ca04a45810d99bd091f3f0e%22%7D%7D`;
            getImagePlaylist(link, urlPlaylist, playlistId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // users images
        // https://open.spotify.com/user/12162875490
        $('a[href*="/user/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var userId = undefined;
            const href = this.href;
            const re = /\/(user)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            userId = m[2];

            const user = HZspotify.users[userId]; // reuse cached data
            if (user) {
                displayPic(link, user.url, user.caption);
                return;
            }

            const urlUser = `https://spclient.wg.spotify.com/user-profile-view/v3/profile/${userId}`;
            getImageUser(link, urlUser, userId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // shows images
        // https://open.spotify.com/show/73BbK5ixaPIFcHlwX4u2E3
        $('a[href*="/show/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var showId = undefined;
            const href = this.href;
            const re = /\/(show)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            showId = m[2];

            const show = HZspotify.shows[showId]; // reuse cached data
            if (show) {
                displayPic(link, show.url, show.caption);
                return;
            }

            const urlShow = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=queryShowMetadataV2&variables=%7B%22uri%22%3A%22spotify%3Ashow%3A${showId}%22%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%225fb034a236a3e8301e9eca0e23def3341ed66c891ea2d4fea374c091dc4b4a6a%22%7D%7D`;
            getImageShow(link, urlShow, showId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        // episodes images
        // https://open.spotify.com/episode/4UJWOHGH2RfOBjLc9THTOM
        $('a[href*="/episode/"]').one('mouseover', function() {

            const link = $(this);
            let data = link.data();

            if (data.hoverZoomMouseOver) return;
            data.hoverZoomMouseOver = true;

            if (access_token == undefined) {
                access_token = getAccessToken();
                if (access_token == undefined) return;
            }

            var episodeId = undefined;
            const href = this.href;
            const re = /\/(episode)\/([^\/\?]{1,})/;
            const m = href.match(re);
            if (m == null) return;
            episodeId = m[2];

            const episode = HZspotify.episodes[episodeId]; // reuse cached data
            if (episode) {
                displayPic(link, episode.url, episode.caption);
                return;
            }

            const urlEpisode = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=getEpisodeOrChapter&variables=%7B%22uri%22%3A%22spotify%3Aepisode%3A${episodeId}%22%7D&extensions=%7B%22persistedQuery%22%3A%7B%22version%22%3A1%2C%22sha256Hash%22%3A%229697538fe993af785c10725a40bb9265a20b998ccd2383bd6f586e01303824e9%22%7D%7D`;
            getImageEpisode(link, urlEpisode, episodeId);

        }).one('mouseleave', function () {
            const link = $(this);
            link.data().hoverZoomMouseOver = false;
        });

        function getAccessToken() {
            const scripts = Array.from(document.scripts);
            const script = scripts.filter(script => /"accessToken"/.test(script.text));
            if (script.length != 1) return undefined;
            try {
                const j = JSON.parse(script[0].text);
                return j.accessToken;
            } catch { return undefined; }
        }

    }
});
