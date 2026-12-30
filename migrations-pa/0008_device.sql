-- What ZENTRA knows about the logger: ports, serial numbers, network, recording interval and location. Never the SIM number.
ALTER TABLE stations ADD COLUMN device TEXT;
