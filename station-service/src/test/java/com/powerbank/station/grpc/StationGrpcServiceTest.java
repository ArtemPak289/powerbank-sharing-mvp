package com.powerbank.station.grpc;

import com.powerbank.proto.station.GetStationsRequest;
import com.powerbank.proto.station.GetStationsResponse;
import com.powerbank.station.entity.Powerbank;
import com.powerbank.station.entity.Station;
import com.powerbank.station.repository.PowerbankRepository;
import com.powerbank.station.repository.StationRepository;
import io.grpc.stub.StreamObserver;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class StationGrpcServiceTest {
    @Test
    void batchesInventoryForStationsOnTheEquator() {
        StationRepository stations = mock();
        PowerbankRepository inventory = mock();
        StreamObserver<GetStationsResponse> output = mock();
        Station a = station("A"), b = station("B");
        var ids = List.of(a.getId(), b.getId());
        when(stations.findNearbyStations(0, 10, 1)).thenReturn(List.of(a, b));
        when(inventory.findByStationIdIn(ids)).thenReturn(List.of(Powerbank.builder()
                .id(UUID.randomUUID()).stationId(b.getId()).slotNumber(1)
                .status(Powerbank.PowerbankStatus.AVAILABLE).build()));

        new StationGrpcService(stations, inventory).getStations(GetStationsRequest.newBuilder()
                .setLongitude(10).setRadiusMeters(1000).build(), output);

        ArgumentCaptor<GetStationsResponse> response = ArgumentCaptor.forClass(GetStationsResponse.class);
        verify(output).onNext(response.capture());
        verify(output).onCompleted();
        assertEquals(0, response.getValue().getStations(0).getAvailableSlots());
        assertEquals(1, response.getValue().getStations(1).getAvailableSlots());
        verify(inventory).findByStationIdIn(ids);
        verifyNoMoreInteractions(inventory);
    }

    private Station station(String name) {
        return Station.builder().id(UUID.randomUUID()).name(name).address("Center")
                .latitude(0d).longitude(10d).totalSlots(4).build();
    }
}
